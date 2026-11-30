import logging
import urllib.parse
from django.conf import settings
from django.contrib.auth import login, logout
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.db import transaction
from django.http import HttpResponseRedirect
from django.shortcuts import get_object_or_404
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_encode, urlsafe_base64_decode
from rest_framework import status, permissions
from rest_framework.authtoken.models import Token
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .auth_services import (
    AuthServiceError,
    is_twilio_configured,
    issue_phone_otp,
    verify_phone_otp_and_resolve_user,
)
from .models import PharmacyProfile, SubscriptionPayment, User
from .oauth import (
    OAuthNotConfiguredError,
    complete_oauth_callback,
    get_providers_status,
    redeem_oauth_exchange_code,
    start_oauth_flow,
)
from .permissions import IsAdminRole, IsPharmacyMember
from .serializers import (
    LoginSerializer,
    OAuthExchangeSerializer,
    OAuthStartSerializer,
    PasswordResetConfirmSerializer,
    PharmacyProfileSerializer,
    PhoneOTPSendSerializer,
    PhoneOTPVerifySerializer,
    StaffCreateSerializer,
    SubscriptionPaymentCreateSerializer,
    SubscriptionPaymentSerializer,
    UserSerializer,
    WorkspaceRegisterSerializer,
)
from .subscription_plans import get_plan_pricing, serialize_public_plans

logger = logging.getLogger(__name__)


def _is_email_delivery_active() -> bool:
    backend = getattr(settings, 'EMAIL_BACKEND', '') or ''
    if not backend or backend == 'django.core.mail.backends.console.EmailBackend':
        return False
    if backend.endswith('smtp.EmailBackend'):
        return bool(getattr(settings, 'EMAIL_HOST', '').strip())
    return True


def _send_account_token_email(
    user: User,
    *,
    subject: str,
    route_path: str,
    intro_line: str,
    outro_line: str,
    log_label: str,
) -> None:
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    action_link = f"{settings.FRONTEND_URL}{route_path}?uid={uid}&token={token}"
    try:
        send_mail(
            subject=subject,
            message=f"Hi {user.username},\n\n{intro_line}\n{action_link}\n\n{outro_line}",
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            fail_silently=False,
        )
    except Exception:
        logger.exception("Failed sending %s email to %s", log_label, user.email)


def _send_verification_email(user: User) -> None:
    _send_account_token_email(
        user,
        subject="Verify your Batchwise Pharmacy workspace email",
        route_path="/verify-email",
        intro_line="Click the link below to verify your email and activate your Batchwise workspace:",
        outro_line="This link expires automatically.",
        log_label="verification",
    )


def _send_password_reset_email(user: User) -> None:
    _send_account_token_email(
        user,
        subject="Reset your Batchwise password",
        route_path="/reset-password",
        intro_line="Use this link to set a new 12+ character password for your Batchwise account:",
        outro_line="If you did not request this, ignore this email.",
        log_label="password reset",
    )


class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        serializer = WorkspaceRegisterSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            if user.email:
                _send_verification_email(user)

            if settings.REQUIRE_EMAIL_VERIFICATION and user.email:
                return Response(
                    {
                        "message": "Workspace created! Please verify your email inbox before signing in.",
                        "email_verification_required": True,
                        "user": UserSerializer(user).data,
                    },
                    status=status.HTTP_201_CREATED,
                )

            token, _ = Token.objects.get_or_create(user=user)
            return Response(
                {
                    "message": "Workspace and Admin account created successfully.",
                    "email_verification_required": False,
                    "user": UserSerializer(user).data,
                    "token": token.key,
                },
                status=status.HTTP_201_CREATED,
            )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class PhoneOTPSendView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        serializer = PhoneOTPSendSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = issue_phone_otp(
                raw_phone=serializer.validated_data['phone_number'],
                purpose=serializer.validated_data['purpose'],
                country_code=serializer.validated_data['country_code'],
            )
            msg = (
                "Verification code sent via SMS."
                if result['delivery'] == 'sms'
                else "Verification code logged in backend dev console (configure TWILIO_* for live SMS)."
            )
            return Response(
                {
                    "message": msg,
                    **result,
                },
                status=status.HTTP_200_OK,
            )
        except AuthServiceError as exc:
            return Response(
                {"code": exc.code, "error": exc.message},
                status=exc.status_code,
            )


class PhoneOTPVerifyView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        serializer = PhoneOTPVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user, is_new = verify_phone_otp_and_resolve_user(
                raw_phone=serializer.validated_data['phone_number'],
                otp_code=serializer.validated_data['otp_code'],
                purpose=serializer.validated_data['purpose'],
                store_name=serializer.validated_data.get('store_name', ''),
                country_code=serializer.validated_data.get('country_code', 'IN'),
            )
            login(request, user)
            token, _ = Token.objects.get_or_create(user=user)
            return Response(
                {
                    "message": (
                        "Workspace created and phone verified!"
                        if is_new
                        else f"Welcome back, {user.username}!"
                    ),
                    "is_new_workspace": is_new,
                    "user": UserSerializer(user).data,
                    "token": token.key,
                },
                status=status.HTTP_201_CREATED if is_new else status.HTTP_200_OK,
            )
        except AuthServiceError as exc:
            return Response(
                {"code": exc.code, "error": exc.message},
                status=exc.status_code,
            )


class OAuthProvidersView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response(
            {
                "social": get_providers_status(),
                "phone_otp": {
                    "sms_configured": is_twilio_configured(),
                    "console_dev": bool(settings.DEBUG and not is_twilio_configured()),
                },
                "email": {
                    "smtp_configured": _is_email_delivery_active(),
                    "verification_required": bool(settings.REQUIRE_EMAIL_VERIFICATION),
                },
            }
        )


class OAuthStartView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request, provider):
        serializer = OAuthStartSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            auth_url = start_oauth_flow(
                provider=provider,
                intent=serializer.validated_data['intent'],
                store_name=serializer.validated_data.get('store_name', ''),
                country_code=serializer.validated_data.get('country_code', 'IN'),
            )
            return Response({"authorization_url": auth_url, "provider": provider})
        except OAuthNotConfiguredError as exc:
            return Response(
                {
                    "code": exc.code,
                    "provider": exc.provider,
                    "required_env": [exc.client_env, exc.secret_env],
                    "callback_uri": exc.callback_uri,
                    "error": exc.message,
                },
                status=exc.status_code,
            )
        except AuthServiceError as exc:
            return Response({"code": exc.code, "error": exc.message}, status=exc.status_code)


class OAuthCallbackView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, provider):
        error_param = request.query_params.get('error', '').strip()
        if error_param:
            qs = urllib.parse.urlencode({'oauth_error': 'cancelled', 'provider': provider})
            return HttpResponseRedirect(f"{settings.FRONTEND_URL}/login?{qs}")

        code = request.query_params.get('code', '').strip()
        state = request.query_params.get('state', '').strip()
        if not code or not state:
            qs = urllib.parse.urlencode({'oauth_error': 'failed', 'provider': provider})
            return HttpResponseRedirect(f"{settings.FRONTEND_URL}/login?{qs}")

        try:
            exchange = complete_oauth_callback(provider=provider, code=code, state_token=state)
            qs = urllib.parse.urlencode({'oauth_code': exchange.code, 'provider': provider})
            return HttpResponseRedirect(f"{settings.FRONTEND_URL}/login?{qs}")
        except AuthServiceError as exc:
            code_map = {
                'OAUTH_NO_ACCOUNT': 'no_account',
                'ACCOUNT_INACTIVE': 'inactive',
            }
            safe_code = code_map.get(exc.code, 'failed')
            qs = urllib.parse.urlencode({'oauth_error': safe_code, 'provider': provider})
            return HttpResponseRedirect(f"{settings.FRONTEND_URL}/login?{qs}")


class OAuthExchangeView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        serializer = OAuthExchangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user, provider, is_new = redeem_oauth_exchange_code(serializer.validated_data['code'])
            login(request, user)
            token, _ = Token.objects.get_or_create(user=user)
            return Response(
                {
                    "message": (
                        "Workspace created via social login!"
                        if is_new
                        else f"Welcome back, {user.username}!"
                    ),
                    "provider": provider,
                    "is_new_workspace": is_new,
                    "user": UserSerializer(user).data,
                    "token": token.key,
                }
            )
        except AuthServiceError as exc:
            return Response({"code": exc.code, "error": exc.message}, status=exc.status_code)


class VerifyEmailView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        uid = request.data.get('uid', '')
        token_val = request.data.get('token', '')
        try:
            user_id = force_str(urlsafe_base64_decode(uid))
            user = User.objects.get(pk=user_id)
        except Exception:
            return Response({'error': 'Invalid verification link.'}, status=status.HTTP_400_BAD_REQUEST)

        if not default_token_generator.check_token(user, token_val):
            return Response({'error': 'Verification link is invalid or expired.'}, status=status.HTTP_400_BAD_REQUEST)

        if not user.is_email_verified:
            user.is_email_verified = True
            user.save(update_fields=['is_email_verified'])

        auth_token, _ = Token.objects.get_or_create(user=user)
        return Response(
            {
                'message': 'Email verified! Your pharmacy workspace is now active.',
                'user': UserSerializer(user).data,
                'token': auth_token.key,
            },
            status=status.HTTP_200_OK,
        )


class ResendVerificationView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        identifier = (request.data.get('email') or request.data.get('username') or '').strip()
        user = (
            User.objects.filter(email__iexact=identifier).first()
            or User.objects.filter(username__iexact=identifier).first()
        )
        if user and not user.is_email_verified and user.email:
            _send_verification_email(user)
        return Response(
            {'message': 'If an unverified account matches that detail, a verification link has been sent.'},
            status=status.HTTP_200_OK,
        )


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        if not _is_email_delivery_active():
            return Response(
                {
                    'code': 'EMAIL_RESET_UNAVAILABLE',
                    'error': (
                        'Automated email delivery is temporarily unavailable. '
                        'Ask your pharmacy Admin to reset your password or sign in with Phone Number.'
                    ),
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        email = (request.data.get('email') or '').strip().lower()
        if not email:
            return Response({'error': 'Email address is required.'}, status=status.HTTP_400_BAD_REQUEST)
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if user:
            _send_password_reset_email(user)
        return Response(
            {'message': 'If an account exists with that email, a password reset link has been sent.'},
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        uid = serializer.validated_data['uid']
        token_val = serializer.validated_data['token']
        new_password = serializer.validated_data['new_password']

        try:
            user_id = force_str(urlsafe_base64_decode(uid))
            user = User.objects.get(pk=user_id, is_active=True)
        except Exception:
            return Response({'error': 'Invalid password reset link.'}, status=status.HTTP_400_BAD_REQUEST)

        if not default_token_generator.check_token(user, token_val):
            return Response({'error': 'Password reset link is invalid or expired.'}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(new_password)
        user.is_email_verified = True
        user.save(update_fields=['password', 'is_email_verified'])
        Token.objects.filter(user=user).delete()
        return Response({'message': 'Password updated cleanly! Please sign in with your new password.'})


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.validated_data
            login(request, user)
            token, _ = Token.objects.get_or_create(user=user)
            return Response(
                {
                    "message": f"Welcome back, {user.username}!",
                    "user": UserSerializer(user).data,
                    "token": token.key,
                },
                status=status.HTTP_200_OK,
            )

        errors = serializer.errors
        if errors.get('non_field_errors') and errors['non_field_errors'][0] == 'EMAIL_NOT_VERIFIED':
            return Response(
                {
                    'code': 'EMAIL_NOT_VERIFIED',
                    'error': 'Please verify your email address before signing in.',
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(errors, status=status.HTTP_400_BAD_REQUEST)


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        if request.user.is_authenticated:
            Token.objects.filter(user=request.user).delete()
        logout(request)
        return Response({"message": "Logged out successfully."}, status=status.HTTP_200_OK)


class CurrentUserView(APIView):
    """Returns profile, pharmacy workspace, and role of currently logged-in user."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)


class StoreProfileView(APIView):
    permission_classes = [IsPharmacyMember]

    def get(self, request):
        return Response(PharmacyProfileSerializer(request.user.pharmacy).data)

    def put(self, request):
        if request.user.role != User.Role.ADMIN:
            return Response(
                {'error': 'Only an Admin / Store Owner can modify store and UPI bank details.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        profile = request.user.pharmacy
        serializer = PharmacyProfileSerializer(profile, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class StaffManagementView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        staff = User.objects.filter(pharmacy=request.user.pharmacy).order_by('id')
        return Response(UserSerializer(staff, many=True).data)

    def post(self, request):
        serializer = StaffCreateSerializer(
            data=request.data,
            context={'pharmacy': request.user.pharmacy}
        )
        if serializer.is_valid():
            staff_user = serializer.save()
            return Response(UserSerializer(staff_user).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class StaffDetailView(APIView):
    permission_classes = [IsAdminRole]

    def patch(self, request, pk):
        staff_user = get_object_or_404(User, id=pk, pharmacy=request.user.pharmacy)
        if staff_user.id == request.user.id and request.data.get('is_active') is False:
            return Response(
                {'error': 'You cannot deactivate your own Admin account.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        allowed_fields = {'role', 'is_active', 'phone_number', 'email'}
        safe_data = {k: v for k, v in request.data.items() if k in allowed_fields}
        serializer = UserSerializer(staff_user, data=safe_data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class SubscriptionPlansView(APIView):
    """Public SaaS pricing tiers for the landing page without exposing private owner UPI details."""
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response(
            {
                'currency': 'INR',
                'currency_symbol': '₹',
                'upi_checkout_enabled': bool(settings.PLATFORM_UPI_VPA),
                'plans': serialize_public_plans(),
            }
        )


class SubscriptionCheckoutView(APIView):
    """
    Authenticated Pharmacy Admin billing view:
    - GET: returns store subscription state, canonical plans, platform owner UPI receiver details, and payment history.
    - POST: records a manual UPI UTR payment with server-derived plan amount and status PENDING_VERIFICATION.
    """
    permission_classes = [IsAdminRole]

    def get(self, request):
        pharmacy = request.user.pharmacy
        payments = pharmacy.subscription_payments.select_related('submitted_by')[:15]
        return Response(
            {
                'subscription': {
                    'plan': pharmacy.subscription_plan,
                    'plan_label': pharmacy.get_subscription_plan_display(),
                    'status': pharmacy.subscription_status,
                    'status_label': pharmacy.get_subscription_status_display(),
                    'valid_until': pharmacy.subscription_valid_until,
                },
                'plans': serialize_public_plans(),
                'platform_upi': {
                    'configured': bool(settings.PLATFORM_UPI_VPA),
                    'vpa': settings.PLATFORM_UPI_VPA,
                    'payee_name': settings.PLATFORM_UPI_NAME or 'Batchwise Cloud',
                    'phone': settings.PLATFORM_UPI_PHONE,
                },
                'payments': SubscriptionPaymentSerializer(payments, many=True).data,
            }
        )

    def post(self, request):
        platform_vpa = settings.PLATFORM_UPI_VPA
        if not platform_vpa:
            return Response(
                {
                    'error': (
                        'Direct UPI subscription upgrade is temporarily unavailable. '
                        'Continue enjoying your 14-day trial or contact Batchwise support.'
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        serializer = SubscriptionPaymentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        _, amount_inr, _ = get_plan_pricing(data['plan_code'], data['billing_cycle'])
        pharmacy = request.user.pharmacy

        with transaction.atomic():
            payment = SubscriptionPayment.objects.create(
                pharmacy=pharmacy,
                submitted_by=request.user,
                plan_code=data['plan_code'],
                billing_cycle=data['billing_cycle'],
                amount_inr=amount_inr,
                payee_vpa=platform_vpa,
                payee_phone=settings.PLATFORM_UPI_PHONE,
                upi_app=(data.get('upi_app') or 'Any UPI App').strip(),
                utr_reference=data['utr_reference'],
                payer_vpa=data.get('payer_vpa', ''),
                status=SubscriptionPayment.Status.PENDING_VERIFICATION,
            )

            if pharmacy.subscription_status in (
                PharmacyProfile.SubscriptionStatus.TRIAL,
                PharmacyProfile.SubscriptionStatus.EXPIRED,
            ):
                pharmacy.subscription_status = PharmacyProfile.SubscriptionStatus.PENDING_VERIFICATION
                pharmacy.save(update_fields=['subscription_status', 'updated_at'])

        return Response(
            {
                'message': (
                    'UPI payment reference recorded! Your Batchwise workspace plan will activate '
                    'as soon as the UTR is verified.'
                ),
                'payment': SubscriptionPaymentSerializer(payment).data,
                'subscription': {
                    'plan': pharmacy.subscription_plan,
                    'plan_label': pharmacy.get_subscription_plan_display(),
                    'status': pharmacy.subscription_status,
                    'status_label': pharmacy.get_subscription_status_display(),
                    'valid_until': pharmacy.subscription_valid_until,
                },
            },
            status=status.HTTP_201_CREATED,
        )

import re
from django.conf import settings
from django.contrib.auth import authenticate
from rest_framework import serializers

from .auth_services import (
    create_pharmacy_workspace_user,
    find_user_by_identifier,
    generate_unique_username,
    normalize_phone_number,
)
from .models import PharmacyProfile, SubscriptionPayment, User, upi_vpa_validator


class PharmacyProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = PharmacyProfile
        fields = [
            'id',
            'store_name',
            'drug_license_number',
            'gstin',
            'phone',
            'address',
            'country_code',
            'currency_code',
            'currency_symbol',
            'tax_label',
            'tax_rate',
            'merchant_upi_vpa',
            'upi_payee_name',
            'subscription_plan',
            'subscription_status',
            'subscription_valid_until',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'subscription_plan',
            'subscription_status',
            'subscription_valid_until',
            'updated_at',
        ]


class UserSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    pharmacy = PharmacyProfileSerializer(read_only=True)
    auth_providers = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'email',
            'role',
            'role_display',
            'phone_number',
            'verified_phone',
            'is_active',
            'is_email_verified',
            'is_phone_verified',
            'auth_providers',
            'pharmacy',
        ]

    def get_auth_providers(self, obj):
        providers = []
        if obj.has_usable_password():
            providers.append('password')
        if obj.is_phone_verified or obj.verified_phone:
            providers.append('phone')
        providers.extend(obj.social_accounts.values_list('provider', flat=True))
        return providers


class WorkspaceRegisterSerializer(serializers.Serializer):
    """
    Public SaaS signup: creates an isolated Pharmacy workspace and sets the founder as its ADMIN.
    Supports Email + Password OR Phone Number + Password registration so phone signup works
    even when external SMS OTP gateways are not configured.
    """
    username = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')
    email = serializers.EmailField(required=False, allow_blank=True, default='')
    password = serializers.CharField(
        write_only=True,
        min_length=12,
        error_messages={'min_length': 'Password must be at least 12 characters long.'}
    )
    phone_number = serializers.CharField(required=False, allow_blank=True, default='')
    store_name = serializers.CharField(required=False, allow_blank=True, max_length=255)
    country_code = serializers.CharField(required=False, default='IN', max_length=5)

    def validate_username(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            return ''
        if len(cleaned) < 3:
            raise serializers.ValidationError("Username must be at least 3 characters long.")
        if not cleaned.replace('_', '').isalnum():
            raise serializers.ValidationError("Username can only contain letters, numbers, and underscores.")
        if User.objects.filter(username__iexact=cleaned).exists():
            raise serializers.ValidationError("This username is already taken.")
        return cleaned

    def validate_email(self, value):
        cleaned = (value or '').strip().lower()
        if not cleaned:
            return ''
        if User.objects.filter(email__iexact=cleaned).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return cleaned

    def validate(self, attrs):
        raw_phone = (attrs.get('phone_number') or '').strip()
        email = (attrs.get('email') or '').strip().lower()
        country = (attrs.get('country_code') or 'IN').upper()

        if not email and not raw_phone:
            raise serializers.ValidationError("Provide either a Work Email or a Mobile Phone Number.")

        if raw_phone:
            try:
                canonical = normalize_phone_number(raw_phone, country)
            except ValueError as exc:
                raise serializers.ValidationError({'phone_number': str(exc)}) from exc
            if (
                User.objects.filter(verified_phone=canonical).exists()
                or User.objects.filter(phone_number=canonical).exists()
            ):
                raise serializers.ValidationError(
                    {'phone_number': 'An account with this phone number already exists.'}
                )
            attrs['phone_number'] = canonical

        if not attrs.get('username'):
            hint = email.split('@')[0] if email else f"phone_{re.sub(r'\\D', '', attrs.get('phone_number', ''))[-6:]}"
            attrs['username'] = generate_unique_username(hint)
        return attrs

    def create(self, validated_data):
        return create_pharmacy_workspace_user(
            username=validated_data['username'],
            email=validated_data.get('email', ''),
            password=validated_data['password'],
            phone_number=validated_data.get('phone_number', ''),
            store_name=validated_data.get('store_name', ''),
            country_code=validated_data.get('country_code', 'IN'),
            is_email_verified=False,
            is_phone_verified=False,
        )


class StaffCreateSerializer(serializers.ModelSerializer):
    """Used strictly by a store ADMIN to provision staff inside their own pharmacy."""
    email = serializers.EmailField(required=True)
    password = serializers.CharField(
        write_only=True,
        min_length=12,
        error_messages={'min_length': 'Password must be at least 12 characters long.'}
    )

    class Meta:
        model = User
        fields = ['username', 'email', 'password', 'role', 'phone_number']

    def validate_username(self, value):
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise serializers.ValidationError("Username must be at least 3 characters long.")
        if not cleaned.replace('_', '').isalnum():
            raise serializers.ValidationError("Username can only contain letters, numbers, and underscores.")
        return cleaned

    def validate_phone_number(self, value):
        raw = (value or '').strip()
        if not raw:
            return ''
        pharmacy = self.context['pharmacy']
        try:
            return normalize_phone_number(raw, getattr(pharmacy, 'country_code', 'IN'))
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc

    def create(self, validated_data):
        pharmacy = self.context['pharmacy']
        phone = validated_data.get('phone_number') or None
        return User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            role=validated_data.get('role', User.Role.COUNTER_STAFF),
            phone_number=phone,
            pharmacy=pharmacy,
            is_email_verified=True,
        )


class LoginSerializer(serializers.Serializer):
    """Authenticates via username, verified email, or phone number + password."""
    username = serializers.CharField(required=False, allow_blank=True)
    identifier = serializers.CharField(required=False, allow_blank=True)
    country_code = serializers.CharField(required=False, default='IN', max_length=5)
    password = serializers.CharField(write_only=True)

    def validate(self, data):
        raw_identifier = (data.get('identifier') or data.get('username') or '').strip()
        if not raw_identifier:
            raise serializers.ValidationError("Enter your username, email, or phone number.")

        matched_user = find_user_by_identifier(raw_identifier, data.get('country_code', 'IN'))
        target_username = matched_user.username if matched_user else raw_identifier
        user = authenticate(username=target_username, password=data['password'])

        if not user:
            raise serializers.ValidationError("Invalid credentials.")
        if not user.is_active:
            raise serializers.ValidationError("This account is inactive.")
        if getattr(settings, 'REQUIRE_EMAIL_VERIFICATION', False) and user.email and not user.is_email_verified:
            raise serializers.ValidationError("EMAIL_NOT_VERIFIED")
        if not user.pharmacy:
            user.pharmacy = PharmacyProfile.get_active_profile()
            user.save(update_fields=['pharmacy'])
        return user


class PhoneOTPSendSerializer(serializers.Serializer):
    phone_number = serializers.CharField(max_length=24)
    purpose = serializers.ChoiceField(choices=['login', 'register'], default='login')
    country_code = serializers.CharField(required=False, default='IN', max_length=5)


class PhoneOTPVerifySerializer(serializers.Serializer):
    phone_number = serializers.CharField(max_length=24)
    otp_code = serializers.CharField(max_length=10)
    purpose = serializers.ChoiceField(choices=['login', 'register'], default='login')
    store_name = serializers.CharField(required=False, allow_blank=True, default='', max_length=255)
    country_code = serializers.CharField(required=False, default='IN', max_length=5)


class OAuthStartSerializer(serializers.Serializer):
    intent = serializers.ChoiceField(choices=['login', 'register'], default='login')
    store_name = serializers.CharField(required=False, allow_blank=True, default='', max_length=255)
    country_code = serializers.CharField(required=False, default='IN', max_length=5)


class OAuthExchangeSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=128)


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(
        write_only=True,
        min_length=12,
        error_messages={'min_length': 'New password must be at least 12 characters long.'}
    )


UTR_REGEX = re.compile(r'^[A-Za-z0-9]{8,40}$')


class SubscriptionPaymentSerializer(serializers.ModelSerializer):
    submitted_by_username = serializers.CharField(source='submitted_by.username', read_only=True)

    class Meta:
        model = SubscriptionPayment
        fields = [
            'id',
            'plan_code',
            'billing_cycle',
            'amount_inr',
            'payee_vpa',
            'payee_phone',
            'upi_app',
            'utr_reference',
            'payer_vpa',
            'status',
            'admin_notes',
            'submitted_by_username',
            'verified_at',
            'created_at',
        ]


class SubscriptionPaymentCreateSerializer(serializers.Serializer):
    plan_code = serializers.ChoiceField(choices=SubscriptionPayment.PlanCode.choices)
    billing_cycle = serializers.ChoiceField(
        choices=SubscriptionPayment.BillingCycle.choices,
        default=SubscriptionPayment.BillingCycle.MONTHLY,
    )
    upi_app = serializers.CharField(required=False, allow_blank=True, default='Any UPI App', max_length=40)
    utr_reference = serializers.CharField(max_length=64)
    payer_vpa = serializers.CharField(required=False, allow_blank=True, default='', max_length=120)

    def validate_utr_reference(self, value):
        cleaned = re.sub(r'[\s\-]+', '', (value or '').strip()).upper()
        if not UTR_REGEX.match(cleaned):
            raise serializers.ValidationError(
                'Enter a valid UPI UTR / transaction reference (8-40 letters or digits, e.g. 431298765432).'
            )
        if SubscriptionPayment.objects.filter(utr_reference__iexact=cleaned).exists():
            raise serializers.ValidationError(
                'This UTR reference has already been submitted. Enter a new transaction reference.'
            )
        return cleaned

    def validate_payer_vpa(self, value):
        cleaned = (value or '').strip()
        if cleaned:
            upi_vpa_validator(cleaned)
        return cleaned

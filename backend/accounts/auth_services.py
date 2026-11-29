import base64
import json
import logging
import os
import re
import secrets
import urllib.error
import urllib.parse
import urllib.request
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.utils import timezone

from .models import PharmacyProfile, PhoneOTP, User

logger = logging.getLogger(__name__)

COUNTRY_DEFAULTS = {
    'IN': {'currency_code': 'INR', 'currency_symbol': '₹', 'tax_label': 'GST', 'tax_rate': Decimal('5.00'), 'dial_code': '+91'},
    'US': {'currency_code': 'USD', 'currency_symbol': '$', 'tax_label': 'Sales Tax', 'tax_rate': Decimal('0.00'), 'dial_code': '+1'},
    'GB': {'currency_code': 'GBP', 'currency_symbol': '£', 'tax_label': 'VAT', 'tax_rate': Decimal('0.00'), 'dial_code': '+44'},
    'AE': {'currency_code': 'AED', 'currency_symbol': 'AED ', 'tax_label': 'VAT', 'tax_rate': Decimal('5.00'), 'dial_code': '+971'},
    'EU': {'currency_code': 'EUR', 'currency_symbol': '€', 'tax_label': 'VAT', 'tax_rate': Decimal('7.00'), 'dial_code': '+49'},
    'KE': {'currency_code': 'KES', 'currency_symbol': 'KSh ', 'tax_label': 'VAT', 'tax_rate': Decimal('0.00'), 'dial_code': '+254'},
}

PHONE_OTP_TTL_MINUTES = 10
PHONE_OTP_MAX_ATTEMPTS = 5
PHONE_OTP_COOLDOWN_SECONDS = 30


class AuthServiceError(Exception):
    def __init__(self, message: str, code: str = 'AUTH_ERROR', status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


def normalize_phone_number(raw_phone: str, country_code: str = 'IN') -> str:
    """Normalizes free-form phone input into canonical E.164 (e.g. +919876543210)."""
    text = (raw_phone or '').strip()
    if not text:
        return ''

    cleaned = re.sub(r'[\s().-]+', '', text)
    if cleaned.startswith('00'):
        cleaned = '+' + cleaned[2:]

    if not cleaned.startswith('+'):
        digits = re.sub(r'\D', '', cleaned)
        if digits.startswith('0') and len(digits) >= 10:
            digits = digits[1:]
        locale = COUNTRY_DEFAULTS.get((country_code or 'IN').upper(), COUNTRY_DEFAULTS['IN'])
        cleaned = f"{locale['dial_code']}{digits}"

    if not re.fullmatch(r'\+[1-9]\d{6,14}', cleaned):
        raise ValueError("Enter a valid phone number with country code (e.g. +91 9876543210).")
    return cleaned


def generate_unique_username(hint: str) -> str:
    """Generates a deterministic-safe unique alphanumeric+underscore username."""
    slug = re.sub(r'[^a-zA-Z0-9_]+', '_', (hint or '').strip().lower()).strip('_')[:20]
    if len(slug) < 3:
        slug = 'pharmacy_user'
    candidate = slug
    while User.objects.filter(username__iexact=candidate).exists():
        suffix = secrets.token_hex(2)
        candidate = f"{slug[:18]}_{suffix}"
    return candidate


def find_user_by_identifier(identifier: str, default_country: str = 'IN') -> User | None:
    """
    Resolves a user cleanly from Username, Email, or Phone Number for password auth.
    Avoids ambiguous non-unique display phone matches.
    """
    raw = (identifier or '').strip()
    if not raw:
        return None

    user = User.objects.filter(username__iexact=raw).first()
    if user:
        return user

    if '@' in raw:
        matches = User.objects.filter(email__iexact=raw)
        if matches.count() == 1:
            return matches.first()
        return None

    try:
        normalized = normalize_phone_number(raw, default_country)
    except ValueError:
        return None

    verified_match = User.objects.filter(verified_phone=normalized).first()
    if verified_match:
        return verified_match

    # Fallback for users who provided a unique phone number during standard signup
    bare_digits = re.sub(r'\D', '', raw)
    candidates = [normalized]
    if bare_digits and bare_digits != normalized:
        candidates.append(bare_digits)
    phone_matches = User.objects.filter(phone_number__in=candidates)
    if phone_matches.count() == 1:
        return phone_matches.first()

    # Handle bare national digits entered without country code on Sign In
    if not raw.startswith('+') and len(bare_digits) >= 7:
        suffix_verified = User.objects.filter(verified_phone__endswith=bare_digits)
        if suffix_verified.count() == 1:
            return suffix_verified.first()
        suffix_unverified = User.objects.filter(phone_number__endswith=bare_digits)
        if suffix_unverified.count() == 1:
            return suffix_unverified.first()
    return None


def find_phone_otp_login_user(normalized_phone: str) -> User | None:
    """
    Resolves verified-phone user (or unambiguous unique registered phone user) for OTP login.
    """
    verified = User.objects.filter(verified_phone=normalized_phone).first()
    if verified:
        return verified
    unverified_matches = User.objects.filter(phone_number=normalized_phone, is_phone_verified=True)
    if unverified_matches.count() == 1:
        return unverified_matches.first()
    return None


@transaction.atomic
def create_pharmacy_workspace_user(
    *,
    username: str,
    email: str = '',
    password: str | None = None,
    phone_number: str = '',
    store_name: str = '',
    country_code: str = 'IN',
    is_email_verified: bool = False,
    is_phone_verified: bool = False,
) -> User:
    """Creates an isolated PharmacyProfile workspace and assigns the founder as its ADMIN."""
    country = (country_code or 'IN').upper()
    locale = COUNTRY_DEFAULTS.get(country, COUNTRY_DEFAULTS['IN'])
    resolved_store = (store_name or '').strip() or f"{username}'s Pharmacy"
    canonical_phone = normalize_phone_number(phone_number, country) if phone_number else ''

    pharmacy = PharmacyProfile.objects.create(
        store_name=resolved_store,
        drug_license_number="PENDING-VERIFICATION",
        phone=canonical_phone[:20],
        country_code=country,
        currency_code=locale['currency_code'],
        currency_symbol=locale['currency_symbol'],
        tax_label=locale['tax_label'],
        tax_rate=locale['tax_rate'],
    )

    extra_fields = {
        'role': User.Role.ADMIN,
        'phone_number': canonical_phone or None,
        'verified_phone': canonical_phone if (is_phone_verified and canonical_phone) else None,
        'pharmacy': pharmacy,
        'is_email_verified': is_email_verified,
        'is_phone_verified': bool(is_phone_verified and canonical_phone),
    }

    if password:
        user = User.objects.create_user(
            username=username,
            email=(email or '').strip().lower(),
            password=password,
            **extra_fields,
        )
    else:
        user = User(
            username=username,
            email=(email or '').strip().lower(),
            **extra_fields,
        )
        user.set_unusable_password()
        user.save()

    return user


def is_twilio_configured() -> bool:
    return bool(
        getattr(settings, 'TWILIO_ACCOUNT_SID', '')
        and getattr(settings, 'TWILIO_AUTH_TOKEN', '')
        and getattr(settings, 'TWILIO_FROM_NUMBER', '')
    )


def _dispatch_sms(phone_number: str, code: str) -> str:
    if is_twilio_configured():
        sid = settings.TWILIO_ACCOUNT_SID
        token = settings.TWILIO_AUTH_TOKEN
        from_num = settings.TWILIO_FROM_NUMBER
        endpoint = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
        body = urllib.parse.urlencode({
            'To': phone_number,
            'From': from_num,
            'Body': f"Your Batchwise Pharmacy verification code is {code}. It expires in {PHONE_OTP_TTL_MINUTES} minutes.",
        }).encode('utf-8')
        creds = base64.b64encode(f"{sid}:{token}".encode('utf-8')).decode('ascii')
        req = urllib.request.Request(
            endpoint,
            data=body,
            headers={
                'Authorization': f"Basic {creds}",
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            method='POST',
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                if resp.status >= 400:
                    raise AuthServiceError(
                        "Failed to dispatch SMS verification code.",
                        code='SMS_DELIVERY_FAILED',
                        status_code=502,
                    )
            return 'sms'
        except urllib.error.URLError as exc:
            logger.exception("Twilio SMS request failed for %s", phone_number)
            raise AuthServiceError(
                "SMS gateway error while sending OTP.",
                code='SMS_DELIVERY_FAILED',
                status_code=502,
            ) from exc

    if settings.DEBUG:
        logger.info("[DEV CONSOLE SMS] OTP for %s: %s (expires in %dm)", phone_number, code, PHONE_OTP_TTL_MINUTES)
        print(f"[BATCHWISE DEV SMS] Phone={phone_number} OTP={code}")
        return 'console'

    raise AuthServiceError(
        "SMS verification provider is not configured on this server. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER or use Password / OAuth sign-in.",
        code='SMS_NOT_CONFIGURED',
        status_code=503,
    )


def issue_phone_otp(raw_phone: str, purpose: str, country_code: str = 'IN') -> dict:
    try:
        canonical_phone = normalize_phone_number(raw_phone, country_code)
    except ValueError as exc:
        raise AuthServiceError(str(exc), code='INVALID_PHONE', status_code=400) from exc

    if not canonical_phone:
        raise AuthServiceError("Phone number is required.", code='INVALID_PHONE', status_code=400)

    if purpose not in (PhoneOTP.Purpose.LOGIN, PhoneOTP.Purpose.REGISTER):
        raise AuthServiceError("Invalid OTP purpose.", code='INVALID_PURPOSE', status_code=400)

    if purpose == PhoneOTP.Purpose.REGISTER:
        if User.objects.filter(verified_phone=canonical_phone).exists():
            raise AuthServiceError(
                "An account with this verified phone number already exists. Switch to Sign In instead.",
                code='PHONE_ALREADY_REGISTERED',
                status_code=400,
            )
    else:
        existing = find_phone_otp_login_user(canonical_phone)
        if not existing:
            # Also check if a user signed up with phone_number + password and wants to link/verify via OTP
            unique_unverified = User.objects.filter(phone_number=canonical_phone)
            if unique_unverified.count() != 1:
                raise AuthServiceError(
                    "No workspace account is registered with this verified phone number. Switch to Create Workspace to register with your phone.",
                    code='PHONE_NOT_REGISTERED',
                    status_code=404,
                )
            existing = unique_unverified.first()
        if not existing.is_active:
            raise AuthServiceError("This account is inactive.", code='ACCOUNT_INACTIVE', status_code=403)

    recent_cutoff = timezone.now() - timedelta(seconds=PHONE_OTP_COOLDOWN_SECONDS)
    if PhoneOTP.objects.filter(phone_number=canonical_phone, purpose=purpose, created_at__gte=recent_cutoff).exists():
        raise AuthServiceError(
            f"Please wait {PHONE_OTP_COOLDOWN_SECONDS} seconds before requesting another verification code.",
            code='OTP_COOLDOWN',
            status_code=429,
        )

    code = f"{secrets.randbelow(1_000_000):06d}"
    PhoneOTP.objects.filter(phone_number=canonical_phone, purpose=purpose, is_used=False).update(is_used=True)
    otp_record = PhoneOTP.objects.create(
        phone_number=canonical_phone,
        purpose=purpose,
        code_hash=make_password(code),
        expires_at=timezone.now() + timedelta(minutes=PHONE_OTP_TTL_MINUTES),
    )

    try:
        delivery = _dispatch_sms(canonical_phone, code)
    except AuthServiceError:
        otp_record.delete()
        raise

    return {
        'phone_number': canonical_phone,
        'delivery': delivery,
        'expires_in_seconds': PHONE_OTP_TTL_MINUTES * 60,
    }


@transaction.atomic
def verify_phone_otp_and_resolve_user(
    *,
    raw_phone: str,
    otp_code: str,
    purpose: str,
    store_name: str = '',
    country_code: str = 'IN',
) -> tuple[User, bool]:
    try:
        canonical_phone = normalize_phone_number(raw_phone, country_code)
    except ValueError as exc:
        raise AuthServiceError(str(exc), code='INVALID_PHONE', status_code=400) from exc

    cleaned_code = re.sub(r'\s+', '', otp_code or '')
    if not re.fullmatch(r'\d{6}', cleaned_code):
        raise AuthServiceError("Enter the 6-digit verification code.", code='INVALID_OTP_FORMAT', status_code=400)

    otp_obj = (
        PhoneOTP.objects.select_for_update()
        .filter(phone_number=canonical_phone, purpose=purpose, is_used=False)
        .order_by('-created_at')
        .first()
    )
    if not otp_obj:
        raise AuthServiceError("No active verification code found. Request a new code.", code='OTP_NOT_FOUND', status_code=400)

    if timezone.now() > otp_obj.expires_at:
        otp_obj.is_used = True
        otp_obj.save(update_fields=['is_used'])
        raise AuthServiceError("Verification code expired. Please request a new code.", code='OTP_EXPIRED', status_code=400)

    if otp_obj.attempts >= PHONE_OTP_MAX_ATTEMPTS:
        otp_obj.is_used = True
        otp_obj.save(update_fields=['is_used'])
        raise AuthServiceError("Too many incorrect OTP attempts. Request a fresh verification code.", code='OTP_LOCKED', status_code=429)

    if not check_password(cleaned_code, otp_obj.code_hash):
        otp_obj.attempts += 1
        if otp_obj.attempts >= PHONE_OTP_MAX_ATTEMPTS:
            otp_obj.is_used = True
        otp_obj.save(update_fields=['attempts', 'is_used'])
        remaining = max(0, PHONE_OTP_MAX_ATTEMPTS - otp_obj.attempts)
        raise AuthServiceError(
            f"Incorrect verification code. {remaining} attempt(s) remaining." if remaining else "Too many incorrect OTP attempts. Request a fresh code.",
            code='OTP_MISMATCH',
            status_code=400,
        )

    otp_obj.is_used = True
    otp_obj.save(update_fields=['is_used'])

    if purpose == PhoneOTP.Purpose.REGISTER:
        if User.objects.filter(verified_phone=canonical_phone).exists():
            raise AuthServiceError(
                "This phone number is already registered to a workspace.",
                code='PHONE_ALREADY_REGISTERED',
                status_code=400,
            )
        tail_digits = re.sub(r'\D', '', canonical_phone)[-6:] or secrets.token_hex(3)
        username = generate_unique_username(f"phone_{tail_digits}")
        user = create_pharmacy_workspace_user(
            username=username,
            phone_number=canonical_phone,
            store_name=store_name or f"Pharmacy {tail_digits}",
            country_code=country_code,
            is_phone_verified=True,
        )
        return user, True

    user = find_phone_otp_login_user(canonical_phone)
    if not user:
        candidates = User.objects.filter(phone_number=canonical_phone)
        if candidates.count() == 1:
            user = candidates.first()
        else:
            raise AuthServiceError("No matching phone account found.", code='PHONE_NOT_REGISTERED', status_code=404)

    if not user.is_active:
        raise AuthServiceError("This account is inactive.", code='ACCOUNT_INACTIVE', status_code=403)

    update_fields = []
    if not user.verified_phone and not User.objects.filter(verified_phone=canonical_phone).exists():
        user.verified_phone = canonical_phone
        update_fields.append('verified_phone')
    if not user.is_phone_verified:
        user.is_phone_verified = True
        update_fields.append('is_phone_verified')
    if not user.pharmacy:
        user.pharmacy = PharmacyProfile.get_active_profile()
        update_fields.append('pharmacy')
    if update_fields:
        user.save(update_fields=update_fields)

    return user, False

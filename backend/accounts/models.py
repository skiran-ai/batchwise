from decimal import Decimal
from django.contrib.auth.models import AbstractUser
from django.core.validators import RegexValidator
from django.db import models


upi_vpa_validator = RegexValidator(
    regex=r'^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$',
    message="Enter a valid UPI VPA (e.g., srilakshmi@okicici)."
)


class PharmacyProfile(models.Model):
    """
    Multi-tenant Pharmacy / Store workspace.
    Stores the pharmacy's legal identity, localization/currency, tax config, and settlement details.
    """
    store_name = models.CharField(max_length=255, default="Batchwise Pharmacy")
    drug_license_number = models.CharField(max_length=100, default="DL-2026-PENDING")
    gstin = models.CharField(max_length=30, blank=True, default="")
    phone = models.CharField(max_length=20, blank=True, default="")
    address = models.TextField(blank=True, default="")

    # Global SaaS Localization & Tax Settings
    country_code = models.CharField(max_length=5, default="IN", help_text="ISO 3166-1 alpha-2 country code")
    currency_code = models.CharField(max_length=5, default="INR", help_text="ISO 4217 currency code")
    currency_symbol = models.CharField(max_length=8, default="₹")
    tax_label = models.CharField(max_length=30, default="GST", help_text="e.g. GST, VAT, Sales Tax")
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("5.00"))

    # Bank-linked Merchant UPI ID (for India/INR stores) where customer payments settle directly
    merchant_upi_vpa = models.CharField(
        max_length=120,
        blank=True,
        default="",
        validators=[upi_vpa_validator],
        help_text="Pharmacy owner's merchant UPI ID (funds settle here directly)"
    )
    upi_payee_name = models.CharField(
        max_length=120,
        blank=True,
        default="",
        help_text="Business name shown inside customer's GPay/PhonePe app"
    )
    created_at = models.DateTimeField(auto_now_add=True, null=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.store_name} ({self.currency_code})"

    @classmethod
    def get_active_profile(cls):
        obj, _ = cls.objects.get_or_create(
            id=1,
            defaults={
                "store_name": "Batchwise Pharmacy",
                "drug_license_number": "DL-2026-MED-8491",
            },
        )
        return obj


class User(AbstractUser):
    class Role(models.TextChoices):
        ADMIN = 'ADMIN', 'Admin / Owner'
        PHARMACIST = 'PHARMACIST', 'Pharmacist'
        COUNTER_STAFF = 'COUNTER_STAFF', 'Counter Staff'
        INVENTORY_STAFF = 'INVENTORY_STAFF', 'Inventory Staff'

    pharmacy = models.ForeignKey(
        PharmacyProfile,
        on_delete=models.CASCADE,
        related_name='staff_members',
        null=True,
        blank=True,
        help_text="Tenant workspace this user belongs to."
    )
    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.COUNTER_STAFF,
        help_text="Designates the user's role and permission level in Batchwise."
    )
    phone_number = models.CharField(max_length=24, blank=True, null=True)
    verified_phone = models.CharField(
        max_length=24,
        unique=True,
        blank=True,
        null=True,
        help_text="Canonical E.164 verified phone number bound for OTP sign-in."
    )
    is_email_verified = models.BooleanField(default=False)
    is_phone_verified = models.BooleanField(default=False)

    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"


class SocialAccount(models.Model):
    class Provider(models.TextChoices):
        GOOGLE = 'google', 'Google'
        FACEBOOK = 'facebook', 'Facebook'
        TWITTER = 'twitter', 'X (Twitter)'

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='social_accounts')
    provider = models.CharField(max_length=20, choices=Provider.choices)
    provider_user_id = models.CharField(max_length=255)
    email = models.EmailField(blank=True, default='')
    handle = models.CharField(max_length=150, blank=True, default='')
    display_name = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['provider', 'provider_user_id'],
                name='unique_social_provider_account',
            )
        ]

    def __str__(self):
        return f"{self.provider}:{self.provider_user_id} -> {self.user.username}"


class PhoneOTP(models.Model):
    class Purpose(models.TextChoices):
        LOGIN = 'login', 'Login'
        REGISTER = 'register', 'Register'

    phone_number = models.CharField(max_length=24, db_index=True)
    purpose = models.CharField(max_length=16, choices=Purpose.choices)
    code_hash = models.CharField(max_length=255)
    attempts = models.PositiveSmallIntegerField(default=0)
    is_used = models.BooleanField(default=False)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=['phone_number', 'purpose', '-created_at']),
        ]


class OAuthState(models.Model):
    state = models.CharField(max_length=128, unique=True)
    provider = models.CharField(max_length=20, choices=SocialAccount.Provider.choices)
    intent = models.CharField(max_length=16, default='login')
    store_name = models.CharField(max_length=255, blank=True, default='')
    country_code = models.CharField(max_length=5, default='IN')
    code_verifier = models.CharField(max_length=128, blank=True, default='')
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)


class OAuthExchangeCode(models.Model):
    code = models.CharField(max_length=128, unique=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='oauth_exchange_codes')
    provider = models.CharField(max_length=20, choices=SocialAccount.Provider.choices)
    is_new_workspace = models.BooleanField(default=False)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

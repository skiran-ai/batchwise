from datetime import timedelta
from decimal import Decimal
from django.contrib.auth.models import AbstractUser
from django.core.validators import RegexValidator
from django.db import models, transaction
from django.utils import timezone


upi_vpa_validator = RegexValidator(
    regex=r'^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$',
    message="Enter a valid UPI VPA (e.g., srilakshmi@okicici)."
)


class PharmacyProfile(models.Model):
    """
    Multi-tenant Pharmacy / Store workspace.
    Stores the pharmacy's legal identity, localization/currency, tax config,
    POS settlement details, and Batchwise SaaS subscription status.
    """
    class SubscriptionPlan(models.TextChoices):
        TRIAL = 'TRIAL', '14-Day Clinical Trial'
        STARTER = 'STARTER', 'Starter Store'
        GROWTH = 'GROWTH', 'Growth Multi-Counter'
        ENTERPRISE = 'ENTERPRISE', 'Chain & Hospital'

    class SubscriptionStatus(models.TextChoices):
        TRIAL = 'TRIAL', 'Trial Active'
        PENDING_VERIFICATION = 'PENDING_VERIFICATION', 'Payment Under Verification'
        ACTIVE = 'ACTIVE', 'Active'
        EXPIRED = 'EXPIRED', 'Expired'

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

    # Batchwise SaaS Subscription State (read-only via StoreProfileView; activated by platform verification)
    subscription_plan = models.CharField(
        max_length=20,
        choices=SubscriptionPlan.choices,
        default=SubscriptionPlan.TRIAL,
    )
    subscription_status = models.CharField(
        max_length=24,
        choices=SubscriptionStatus.choices,
        default=SubscriptionStatus.TRIAL,
    )
    subscription_valid_until = models.DateField(null=True, blank=True)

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


class SubscriptionPayment(models.Model):
    """
    Manual UPI / UTR SaaS subscription payment ledger settling directly to the Batchwise platform owner's UPI.
    Always enters as PENDING_VERIFICATION and is only marked VERIFIED after platform admin confirmation.
    """
    class PlanCode(models.TextChoices):
        STARTER = 'STARTER', 'Starter Store'
        GROWTH = 'GROWTH', 'Growth Multi-Counter'
        ENTERPRISE = 'ENTERPRISE', 'Chain & Hospital'

    class BillingCycle(models.TextChoices):
        MONTHLY = 'MONTHLY', 'Monthly (30 days)'
        ANNUAL = 'ANNUAL', 'Annual (365 days)'

    class Status(models.TextChoices):
        PENDING_VERIFICATION = 'PENDING_VERIFICATION', 'Pending Verification'
        VERIFIED = 'VERIFIED', 'Verified & Activated'
        REJECTED = 'REJECTED', 'Rejected'

    pharmacy = models.ForeignKey(
        PharmacyProfile,
        on_delete=models.CASCADE,
        related_name='subscription_payments',
    )
    submitted_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='submitted_subscription_payments',
    )
    plan_code = models.CharField(max_length=20, choices=PlanCode.choices)
    billing_cycle = models.CharField(max_length=16, choices=BillingCycle.choices, default=BillingCycle.MONTHLY)
    amount_inr = models.DecimalField(max_digits=10, decimal_places=2)
    payee_vpa = models.CharField(max_length=120)
    payee_phone = models.CharField(max_length=24, blank=True, default='')
    upi_app = models.CharField(max_length=40, blank=True, default='Any UPI App')
    utr_reference = models.CharField(
        max_length=64,
        unique=True,
        help_text="12-digit UPI UTR / Bank transaction reference submitted by the store owner.",
    )
    payer_vpa = models.CharField(
        max_length=120,
        blank=True,
        default='',
        validators=[upi_vpa_validator],
    )
    status = models.CharField(
        max_length=24,
        choices=Status.choices,
        default=Status.PENDING_VERIFICATION,
    )
    admin_notes = models.TextField(blank=True, default='')
    verified_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='verified_subscription_payments',
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.pharmacy.store_name} - {self.plan_code} ({self.utr_reference}) [{self.status}]"

    @transaction.atomic
    def approve_and_activate(self, admin_user=None, notes=''):
        """Verify UTR payment and activate or extend the pharmacy's SaaS subscription atomically."""
        if self.status == self.Status.VERIFIED:
            return
        days = 365 if self.billing_cycle == self.BillingCycle.ANNUAL else 30
        today = timezone.localdate()
        base_date = self.pharmacy.subscription_valid_until
        start_from = base_date if (base_date and base_date > today) else today

        self.pharmacy.subscription_plan = self.plan_code
        self.pharmacy.subscription_status = PharmacyProfile.SubscriptionStatus.ACTIVE
        self.pharmacy.subscription_valid_until = start_from + timedelta(days=days)
        self.pharmacy.save(
            update_fields=[
                'subscription_plan',
                'subscription_status',
                'subscription_valid_until',
                'updated_at',
            ]
        )

        self.status = self.Status.VERIFIED
        self.verified_by = admin_user
        self.verified_at = timezone.now()
        if notes:
            self.admin_notes = notes
        self.save(update_fields=['status', 'verified_by', 'verified_at', 'admin_notes', 'updated_at'])

    @transaction.atomic
    def reject(self, admin_user=None, notes=''):
        """Mark payment rejected and revert store status out of PENDING_VERIFICATION when appropriate."""
        self.status = self.Status.REJECTED
        self.verified_by = admin_user
        self.verified_at = timezone.now()
        if notes:
            self.admin_notes = notes
        self.save(update_fields=['status', 'verified_by', 'verified_at', 'admin_notes', 'updated_at'])

        if self.pharmacy.subscription_status == PharmacyProfile.SubscriptionStatus.PENDING_VERIFICATION:
            has_other_pending = self.pharmacy.subscription_payments.filter(
                status=self.Status.PENDING_VERIFICATION
            ).exists()
            if not has_other_pending:
                today = timezone.localdate()
                valid_until = self.pharmacy.subscription_valid_until
                if valid_until and valid_until >= today and self.pharmacy.subscription_plan != PharmacyProfile.SubscriptionPlan.TRIAL:
                    self.pharmacy.subscription_status = PharmacyProfile.SubscriptionStatus.ACTIVE
                else:
                    self.pharmacy.subscription_status = PharmacyProfile.SubscriptionStatus.TRIAL
                self.pharmacy.save(update_fields=['subscription_status', 'updated_at'])

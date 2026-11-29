from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import PharmacyProfile, SocialAccount, SubscriptionPayment, User


@admin.register(PharmacyProfile)
class PharmacyProfileAdmin(admin.ModelAdmin):
    list_display = (
        'store_name',
        'country_code',
        'currency_code',
        'subscription_plan',
        'subscription_status',
        'subscription_valid_until',
        'merchant_upi_vpa',
    )
    list_filter = ('subscription_plan', 'subscription_status', 'country_code')
    search_fields = ('store_name', 'drug_license_number', 'merchant_upi_vpa')


@admin.register(SubscriptionPayment)
class SubscriptionPaymentAdmin(admin.ModelAdmin):
    list_display = (
        'utr_reference',
        'pharmacy',
        'plan_code',
        'billing_cycle',
        'amount_inr',
        'payee_vpa',
        'status',
        'created_at',
    )
    list_filter = ('status', 'plan_code', 'billing_cycle')
    search_fields = ('utr_reference', 'pharmacy__store_name', 'payer_vpa', 'payee_vpa')
    readonly_fields = (
        'pharmacy',
        'submitted_by',
        'plan_code',
        'billing_cycle',
        'amount_inr',
        'payee_vpa',
        'payee_phone',
        'utr_reference',
        'payer_vpa',
        'upi_app',
        'verified_by',
        'verified_at',
        'created_at',
    )
    actions = ('approve_selected_payments', 'reject_selected_payments')

    @admin.action(description='Verify UTR and activate selected pharmacy subscriptions')
    def approve_selected_payments(self, request, queryset):
        approved_count = 0
        for payment in queryset.select_related('pharmacy'):
            if payment.status != SubscriptionPayment.Status.VERIFIED:
                payment.approve_and_activate(admin_user=request.user)
                approved_count += 1
        self.message_user(request, f"Approved and activated {approved_count} subscription payment(s).")

    @admin.action(description='Reject selected pending subscription payments')
    def reject_selected_payments(self, request, queryset):
        rejected_count = 0
        for payment in queryset.select_related('pharmacy'):
            if payment.status == SubscriptionPayment.Status.PENDING_VERIFICATION:
                payment.reject(admin_user=request.user)
                rejected_count += 1
        self.message_user(request, f"Rejected {rejected_count} subscription payment(s).")


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    list_display = (
        'username',
        'email',
        'verified_phone',
        'role',
        'is_email_verified',
        'is_phone_verified',
        'is_active',
    )
    list_filter = ('role', 'is_email_verified', 'is_phone_verified', 'is_staff', 'is_active')

    fieldsets = UserAdmin.fieldsets + (
        (
            'Pharmacy Role & Multi-Auth Details',
            {'fields': ('role', 'pharmacy', 'phone_number', 'verified_phone', 'is_email_verified', 'is_phone_verified')},
        ),
    )

    add_fieldsets = UserAdmin.add_fieldsets + (
        (
            'Pharmacy Role & Multi-Auth Details',
            {'fields': ('role', 'pharmacy', 'phone_number', 'verified_phone', 'is_phone_verified')},
        ),
    )


@admin.register(SocialAccount)
class SocialAccountAdmin(admin.ModelAdmin):
    list_display = ('provider', 'provider_user_id', 'user', 'email', 'handle', 'created_at')
    list_filter = ('provider',)
    search_fields = ('user__username', 'email', 'handle', 'provider_user_id')

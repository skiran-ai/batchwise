from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import User, SocialAccount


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

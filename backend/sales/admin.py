from django.contrib import admin
from .models import Customer, SalesOrder, SalesItem


class SalesItemInline(admin.TabularInline):
    model = SalesItem
    extra = 1
    fields = ('batch', 'quantity', 'unit_price', 'subtotal')
    readonly_fields = ('subtotal',)


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ('name', 'phone', 'email', 'created_at')
    search_fields = ('name', 'phone')


@admin.register(SalesOrder)
class SalesOrderAdmin(admin.ModelAdmin):
    list_display = ('invoice_number', 'customer', 'cashier', 'total_amount', 'payment_method', 'status', 'created_at')
    list_filter = ('status', 'payment_method', 'created_at')
    search_fields = ('invoice_number', 'customer__name', 'customer__phone')
    inlines = [SalesItemInline]

# Register your models here.

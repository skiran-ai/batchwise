

# Register your models here.
from django.contrib import admin
from .models import Product, Batch, StockMovement


class BatchInline(admin.TabularInline):
    """Shows batches directly inside the Product view."""
    model = Batch
    extra = 1
    fields = ('batch_number', 'expiry_date', 'purchase_rate', 'mrp', 'sale_rate', 'current_stock')


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('name', 'generic_name', 'category', 'is_restricted', 'total_stock_display', 'reorder_level')
    list_filter = ('is_restricted', 'category')
    search_fields = ('name', 'generic_name', 'composition')
    inlines = [BatchInline]

    @admin.display(description="Total Stock (Valid)")
    def total_stock_display(self, obj):
        return obj.total_stock


@admin.register(Batch)
class BatchAdmin(admin.ModelAdmin):
    list_display = ('product', 'batch_number', 'expiry_date', 'current_stock', 'sale_rate', 'expiry_status')
    list_filter = ('expiry_date', 'product')
    search_fields = ('batch_number', 'product__name', 'product__generic_name')

    @admin.display(description="Expiry Status")
    def expiry_status(self, obj):
        if obj.is_expired:
            return "❌ Expired"
        elif obj.is_near_expiry(90):
            return f"⚠️ Near Expiry ({obj.days_until_expiry} days)"
        return "✅ Good"


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ('created_at', 'movement_type', 'batch', 'quantity', 'balance_after', 'reference_id', 'created_by')
    list_filter = ('movement_type', 'created_at')
    search_fields = ('reference_id', 'batch__batch_number', 'batch__product__name')
    
    # Stock movement is an immutable ledger; disable manual edits
    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
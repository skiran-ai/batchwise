from django.contrib import admin, messages
from django.core.exceptions import ValidationError
from .models import Supplier, PurchaseBill, PurchaseItem


class PurchaseItemInline(admin.TabularInline):
    model = PurchaseItem
    extra = 1
    fields = ('product', 'batch_number', 'expiry_date', 'quantity', 'purchase_rate', 'mrp', 'sale_rate', 'subtotal')


@admin.register(Supplier)
class SupplierAdmin(admin.ModelAdmin):
    list_display = ('name', 'contact_person', 'phone', 'gstin', 'is_active')
    search_fields = ('name', 'phone', 'gstin')
    list_filter = ('is_active',)


@admin.register(PurchaseBill)
class PurchaseBillAdmin(admin.ModelAdmin):
    list_display = ('invoice_number', 'supplier', 'invoice_date', 'total_amount', 'status', 'is_ai_drafted', 'approved_by')
    list_filter = ('status', 'is_ai_drafted', 'supplier')
    search_fields = ('invoice_number', 'supplier__name')
    inlines = [PurchaseItemInline]
    actions = ['approve_selected_bills']

    @admin.action(description="Approve selected purchase bills (Add to Inventory)")
    def approve_selected_bills(self, request, queryset):
        success_count = 0
        for bill in queryset:
            if bill.status == PurchaseBill.Status.DRAFT:
                try:
                    bill.approve_bill(user=request.user)
                    success_count += 1
                except ValidationError as e:
                    self.message_user(request, f"Error approving bill {bill.invoice_number}: {e}", level=messages.ERROR)
            else:
                self.message_user(request, f"Bill {bill.invoice_number} is already {bill.get_status_display()}.", level=messages.WARNING)
        
        if success_count > 0:
            self.message_user(request, f"Successfully approved {success_count} bill(s) and updated inventory batches!", level=messages.SUCCESS)

# Register your models here.

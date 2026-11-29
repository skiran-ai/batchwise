from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models, transaction
from django.utils import timezone
from inventory.models import Batch, Product, StockMovement


class Supplier(models.Model):
    """
    Medicine distributor or pharmaceutical company scoped per pharmacy tenant.
    """
    pharmacy = models.ForeignKey(
        'accounts.PharmacyProfile',
        on_delete=models.CASCADE,
        related_name='suppliers',
        null=True,
        blank=True,
    )
    name = models.CharField(max_length=255, db_index=True)
    contact_person = models.CharField(max_length=150, blank=True, null=True)
    phone = models.CharField(max_length=20)
    email = models.EmailField(blank=True, null=True)
    gstin = models.CharField(max_length=20, blank=True, null=True, help_text="GST Number")
    address = models.TextField(blank=True, null=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class PurchaseBill(models.Model):
    """
    Supplier invoice. Can be manually keyed or drafted by AI from an invoice photo.
    """
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft (Pending Verification)'
        APPROVED = 'APPROVED', 'Approved (Stock Added)'
        CANCELLED = 'CANCELLED', 'Cancelled'

    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name='purchase_bills')
    pharmacy = models.ForeignKey(
        'accounts.PharmacyProfile',
        on_delete=models.CASCADE,
        related_name='purchase_bills',
        null=True,
        blank=True,
    )
    invoice_number = models.CharField(max_length=100, db_index=True, help_text="Invoice # from supplier")
    invoice_date = models.DateField(help_text="Date printed on supplier invoice")
    total_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    
    status = models.CharField(
        max_length=20, 
        choices=Status.choices, 
        default=Status.DRAFT,
        help_text="Stock only increments when status is APPROVED"
    )
    
    # AI Bill-Reading Agent tracking
    is_ai_drafted = models.BooleanField(default=False, help_text="True if created by AI OCR Agent")
    bill_image = models.FileField(upload_to='purchase_bills/%Y/%m/', blank=True, null=True)
    ai_confidence = models.FloatField(blank=True, null=True, help_text="Confidence score from OCR/LLM")

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.SET_NULL, 
        null=True, 
        related_name='created_bills'
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True, 
        related_name='approved_bills'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    approved_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        ordering = ['-invoice_date', '-created_at']

    def __str__(self):
        return f"Bill #{self.invoice_number} - {self.supplier.name} ({self.get_status_display()})"

    @transaction.atomic
    def approve_bill(self, user):
        """
        Atomic stock ingestion: updates or creates Batches and logs StockMovements.
        Guarantees that either all items are stocked or none are (consistency).
        """
        if self.status != self.Status.DRAFT:
            raise ValidationError("Only DRAFT bills can be approved.")

        if not self.items.exists():
            raise ValidationError("Cannot approve an empty bill.")

        for item in self.items.select_related('product'):
            # 1. Update or create the batch
            batch, created = Batch.objects.select_for_update().get_or_create(
                product=item.product,
                batch_number=item.batch_number,
                defaults={
                    'expiry_date': item.expiry_date,
                    'purchase_rate': item.purchase_rate,
                    'mrp': item.mrp,
                    'sale_rate': item.sale_rate,
                    'current_stock': 0,
                }
            )

            # Update batch stock & current rates
            batch.current_stock += item.quantity
            batch.purchase_rate = item.purchase_rate
            batch.mrp = item.mrp
            batch.sale_rate = item.sale_rate
            batch.expiry_date = item.expiry_date
            batch.save()

            # 2. Write immutable stock movement ledger entry
            StockMovement.objects.create(
                batch=batch,
                movement_type=StockMovement.MovementType.PURCHASE,
                quantity=item.quantity,
                balance_after=batch.current_stock,
                reference_id=f"BILL-{self.invoice_number}",
                notes=f"Supplier: {self.supplier.name}",
                created_by=user,
            )

        # 3. Mark bill as approved
        self.status = self.Status.APPROVED
        self.approved_by = user
        self.approved_at = timezone.now()
        self.save()


class PurchaseItem(models.Model):
    """
    Individual medicine line item on a purchase bill.
    """
    bill = models.ForeignKey(PurchaseBill, on_delete=models.CASCADE, related_name='items')
    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name='purchase_items')
    batch_number = models.CharField(max_length=100)
    expiry_date = models.DateField(help_text="Expiry date (YYYY-MM-DD)")
    quantity = models.PositiveIntegerField(help_text="Quantity received")
    
    purchase_rate = models.DecimalField(max_digits=10, decimal_places=2)
    mrp = models.DecimalField(max_digits=10, decimal_places=2)
    sale_rate = models.DecimalField(max_digits=10, decimal_places=2)
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)

    def save(self, *args, **kwargs):
        # Auto-calculate subtotal if not explicitly provided
        if not self.subtotal:
            self.subtotal = self.purchase_rate * self.quantity
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.product.name} (Batch: {self.batch_number}, Qty: {self.quantity})"

# Create your models here.

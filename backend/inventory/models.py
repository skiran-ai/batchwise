from datetime import date
from django.conf import settings
from django.db import models


class Product(models.Model):
    """
    Drug Master catalog scoped per pharmacy tenant. Contains brand, salt/generic formula, and safety flags.
    """
    pharmacy = models.ForeignKey(
        'accounts.PharmacyProfile',
        on_delete=models.CASCADE,
        related_name='products',
        null=True,
        blank=True,
    )
    name = models.CharField(max_length=255, db_index=True, help_text="Brand name (e.g. Dolo 650)")
    generic_name = models.CharField(max_length=255, db_index=True, help_text="Generic / Salt formula (e.g. Paracetamol)")
    composition = models.CharField(max_length=255, blank=True, null=True, help_text="Strength (e.g. 650mg)")
    category = models.CharField(max_length=100, blank=True, null=True, help_text="Tablet, Syrup, Injection, etc.")
    
    # Regulatory compliance flag for Schedule H, H1, X drugs (requires prescription)
    is_restricted = models.BooleanField(
        default=False, 
        help_text="Requires prescription or Pharmacist verification (Schedule H/H1/X)"
    )
    
    reorder_level = models.PositiveIntegerField(
        default=10, 
        help_text="Minimum threshold before AI Reorder Agent suggests restocking"
    )
    unit = models.CharField(max_length=50, default="Strip", help_text="Strip, Bottle, Box, Vial")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f"{self.name} ({self.generic_name})"

    @property
    def total_stock(self):
        """Sum of current stock across all non-expired batches."""
        valid_batches = self.batches.filter(expiry_date__gt=date.today())
        return sum(b.current_stock for b in valid_batches)


class Batch(models.Model):
    """
    A specific manufacturing batch of a drug. First-class citizen in Batchwise.
    """
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='batches')
    batch_number = models.CharField(max_length=100, db_index=True)
    expiry_date = models.DateField(db_index=True, help_text="Expiry date (YYYY-MM-DD)")
    
    # Financials per unit
    purchase_rate = models.DecimalField(max_digits=10, decimal_places=2, help_text="Cost price per unit from supplier")
    mrp = models.DecimalField(max_digits=10, decimal_places=2, help_text="Maximum Retail Price printed on pack")
    sale_rate = models.DecimalField(max_digits=10, decimal_places=2, help_text="Discounted / Actual selling price")
    
    current_stock = models.PositiveIntegerField(default=0, help_text="Units currently available in pharmacy")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        # Enforce unique batch numbers per product
        constraints = [
            models.UniqueConstraint(fields=['product', 'batch_number'], name='unique_product_batch')
        ]
        # Order by earliest expiring first (FEFO: First-Expiry-First-Out)
        ordering = ['expiry_date']

    def __str__(self):
        return f"{self.product.name} | Batch: {self.batch_number} | Exp: {self.expiry_date} | Stock: {self.current_stock}"

    @property
    def is_expired(self):
        return self.expiry_date <= date.today()

    @property
    def days_until_expiry(self):
        return (self.expiry_date - date.today()).days

    def is_near_expiry(self, threshold_days=90):
        """Returns True if expiring within threshold_days and not yet expired."""
        return 0 < self.days_until_expiry <= threshold_days


class StockMovement(models.Model):
    """
    Immutable ledger for every stock change (Purchase, Sale, Return, Expiry disposal).
    """
    class MovementType(models.TextChoices):
        PURCHASE = 'PURCHASE', 'Supplier Purchase'
        SALE = 'SALE', 'Customer Sale'
        SALE_RETURN = 'SALE_RETURN', 'Customer Return'
        PURCHASE_RETURN = 'PURCHASE_RETURN', 'Supplier Return'
        EXPIRED_DISPOSAL = 'EXPIRED_DISPOSAL', 'Expired Stock Disposal'
        ADJUSTMENT = 'ADJUSTMENT', 'Audit / Physical Count Adjustment'

    batch = models.ForeignKey(Batch, on_delete=models.PROTECT, related_name='movements')
    movement_type = models.CharField(max_length=30, choices=MovementType.choices)
    quantity = models.IntegerField(help_text="Positive for incoming stock, negative for outgoing stock")
    balance_after = models.PositiveIntegerField(help_text="Stock balance of this batch immediately after movement")
    reference_id = models.CharField(max_length=100, blank=True, null=True, help_text="Invoice # or Bill #")
    notes = models.TextField(blank=True, null=True)
    
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True,
        help_text="User who performed this movement"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.movement_type} | {self.batch.product.name} ({self.batch.batch_number}) | Qty: {self.quantity}"

# Create your models here.

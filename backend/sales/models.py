from decimal import Decimal
import uuid
from datetime import date
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from inventory.models import Batch


class Customer(models.Model):
    """
    Patient or walk-in buyer scoped per pharmacy tenant.
    """
    pharmacy = models.ForeignKey(
        'accounts.PharmacyProfile',
        on_delete=models.CASCADE,
        related_name='customers',
        null=True,
        blank=True,
    )
    name = models.CharField(max_length=200)
    phone = models.CharField(max_length=20, blank=True, null=True, db_index=True)
    email = models.EmailField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f"{self.name} ({self.phone or 'No phone'})"


class SalesOrder(models.Model):
    """
    Counter bill / Retail sales invoice scoped per pharmacy tenant.
    """
    class PaymentMethod(models.TextChoices):
        CASH = 'CASH', 'Cash'
        UPI = 'UPI', 'UPI / QR'
        CARD = 'CARD', 'Credit / Debit Card'

    class Status(models.TextChoices):
        COMPLETED = 'COMPLETED', 'Completed'
        CANCELLED = 'CANCELLED', 'Cancelled'

    pharmacy = models.ForeignKey(
        'accounts.PharmacyProfile',
        on_delete=models.CASCADE,
        related_name='sales_orders',
        null=True,
        blank=True,
    )
    invoice_number = models.CharField(max_length=50, unique=True, db_index=True)
    customer = models.ForeignKey(Customer, on_delete=models.SET_NULL, null=True, blank=True, related_name='orders')
    cashier = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='sales_billed')

    payment_method = models.CharField(max_length=20, choices=PaymentMethod.choices, default=PaymentMethod.CASH)
    payment_provider = models.CharField(
        max_length=30,
        blank=True,
        default='',
        help_text="Sub-provider such as GPay, PhonePe, Paytm, BHIM_UPI, EMV_CARD, or CASH"
    )
    payment_reference = models.CharField(
        max_length=120,
        blank=True,
        default='',
        help_text="UPI UTR or card/gateway transaction reference"
    )
    cash_tendered = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    change_returned = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'))
    total_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'))
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.COMPLETED)

    # Regulatory compliance for Schedule H / H1 / X / controlled prescriptions
    doctor_name = models.CharField(max_length=200, blank=True, null=True, help_text="Prescribing Doctor name")
    prescription_number = models.CharField(max_length=100, blank=True, null=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Invoice #{self.invoice_number} - {self.total_amount} ({self.get_payment_method_display()})"

    @classmethod
    def generate_invoice_number(cls):
        today_str = date.today().strftime('%Y%m%d')
        unique_suffix = uuid.uuid4().hex[:6].upper()
        return f"INV-{today_str}-{unique_suffix}"


class SalesItem(models.Model):
    """
    Line item sold from a specific drug batch.
    """
    order = models.ForeignKey(SalesOrder, on_delete=models.CASCADE, related_name='items')
    batch = models.ForeignKey(Batch, on_delete=models.PROTECT, related_name='sales_items')
    quantity = models.PositiveIntegerField()
    unit_price = models.DecimalField(max_digits=10, decimal_places=2, help_text="Sale rate charged")
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)

    def clean(self):
        if self.batch.is_expired:
            raise ValidationError(f"Batch {self.batch.batch_number} expired on {self.batch.expiry_date} and cannot be sold.")

    def save(self, *args, **kwargs):
        if not self.subtotal:
            self.subtotal = self.unit_price * self.quantity
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.batch.product.name} (Batch: {self.batch.batch_number}) x {self.quantity}"

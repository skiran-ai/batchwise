from datetime import date, datetime
from decimal import Decimal
from django.db import transaction
from django.utils.dateparse import parse_date

from inventory.models import Product, Batch
from purchases.models import Supplier, PurchaseBill, PurchaseItem
from .providers import get_llm_provider


def _safe_date(raw_value, fallback: date) -> date:
    if isinstance(raw_value, date):
        return raw_value
    text = str(raw_value or '').strip()
    if not text:
        return fallback
    parsed = parse_date(text)
    if parsed:
        return parsed
    for fmt in ('%d/%m/%Y', '%d-%m-%Y', '%m/%d/%Y', '%m/%y'):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return fallback


class PurchaseBillAgent:
    """
    Tenant-scoped AI Agent that extracts supplier invoices (text or image),
    audits purchase-rate hikes & margin anomalies against historical data,
    and drafts a PurchaseBill for human verification before writing stock.
    """

    def __init__(self, provider=None):
        self.provider = provider or get_llm_provider()

    @transaction.atomic
    def draft_bill_from_input(
        self,
        pharmacy,
        invoice_text: str = "",
        user=None,
        uploaded_file=None,
    ) -> tuple[PurchaseBill, list[str]]:
        image_bytes = None
        mime_type = "image/jpeg"
        if uploaded_file is not None:
            mime_type = getattr(uploaded_file, "content_type", "image/jpeg") or "image/jpeg"
            image_bytes = uploaded_file.read()
            if hasattr(uploaded_file, "seek"):
                uploaded_file.seek(0)

        extracted = self.provider.extract_bill_data(
            invoice_text=invoice_text or "",
            image_bytes=image_bytes,
            mime_type=mime_type,
        )

        supplier_name = (extracted.get("supplier_name") or "Unknown Supplier").strip()
        invoice_number = (extracted.get("invoice_number") or f"DRAFT-{date.today().strftime('%Y%m%d')}").strip()
        invoice_date = _safe_date(extracted.get("invoice_date"), date.today())
        raw_items = extracted.get("items", [])

        supplier, _ = Supplier.objects.get_or_create(
            pharmacy=pharmacy,
            name=supplier_name,
            defaults={"phone": "0000000000", "is_active": True}
        )

        bill = PurchaseBill.objects.create(
            pharmacy=pharmacy,
            supplier=supplier,
            invoice_number=invoice_number,
            invoice_date=invoice_date,
            status=PurchaseBill.Status.DRAFT,
            is_ai_drafted=True,
            ai_confidence=0.92 if raw_items else 0.50,
            bill_image=uploaded_file,
            created_by=user
        )

        total_amount = Decimal('0.00')
        audit_warnings: list[str] = []

        for item in raw_items:
            drug_name = (item.get("drug_name") or "").strip()
            if not drug_name:
                continue

            product = Product.objects.filter(pharmacy=pharmacy, name__iexact=drug_name).first()
            if not product:
                product = Product.objects.filter(pharmacy=pharmacy, name__icontains=drug_name).first()

            if not product:
                product = Product.objects.create(
                    pharmacy=pharmacy,
                    name=drug_name,
                    generic_name="Requires Generic Mapping",
                    category="Tablet",
                    unit="Strip",
                    reorder_level=10
                )

            quantity = int(item.get("quantity", 1) or 1)
            prate = Decimal(str(item.get("purchase_rate", "10.00")))
            mrp = Decimal(str(item.get("mrp", "15.00")))
            srate = Decimal(str(item.get("sale_rate", mrp)))
            subtotal = prate * quantity
            total_amount += subtotal

            # Agentic Cost & Margin Audit
            if srate > mrp:
                audit_warnings.append(
                    f"{product.name}: Sale rate ({srate}) exceeds printed MRP ({mrp})."
                )
            if prate >= srate:
                audit_warnings.append(
                    f"{product.name}: Purchase rate ({prate}) >= Sale rate ({srate}) — zero/negative margin."
                )

            last_batch = Batch.objects.filter(product=product).order_by('-created_at').first()
            if last_batch and last_batch.purchase_rate > 0:
                pct_diff = ((prate - last_batch.purchase_rate) / last_batch.purchase_rate) * 100
                if pct_diff >= Decimal('10.0'):
                    audit_warnings.append(
                        f"{product.name}: Supplier rate increased by +{pct_diff:.1f}% vs last batch ({last_batch.purchase_rate} -> {prate})."
                    )

            PurchaseItem.objects.create(
                bill=bill,
                product=product,
                batch_number=item.get("batch_number", "BATCH-X"),
                expiry_date=_safe_date(item.get("expiry_date"), date(2027, 12, 31)),
                quantity=quantity,
                purchase_rate=prate,
                mrp=mrp,
                sale_rate=srate,
                subtotal=subtotal
            )

        if not raw_items:
            audit_warnings.append(
                "No medicine line items were extracted automatically. Paste structured invoice text or use the sample format above before approving."
            )

        bill.total_amount = total_amount
        bill.save(update_fields=['total_amount'])
        return bill, audit_warnings

from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
import uuid

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsPharmacyMember, IsInventoryStaff, IsPharmacistOrAdmin
from .models import Product, Batch, StockMovement
from .serializers import ProductSerializer, BatchSerializer, StockMovementSerializer


class ProductViewSet(viewsets.ModelViewSet):
    """
    Tenant-scoped API endpoint for Drug Master (Products).
    Supports search by name, generic name, and composition.
    """
    serializer_class = ProductSerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'generic_name', 'composition', 'category']
    ordering_fields = ['name', 'created_at']

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            return [IsPharmacyMember()]
        return [IsInventoryStaff()]

    def get_queryset(self):
        return (
            Product.objects.filter(pharmacy=self.request.user.pharmacy)
            .prefetch_related('batches')
        )

    def perform_create(self, serializer):
        serializer.save(pharmacy=self.request.user.pharmacy)


class BatchViewSet(viewsets.ModelViewSet):
    """
    Tenant-scoped API endpoint for Batches with expiry filtering & pharmacist clinical actions.
    """
    serializer_class = BatchSerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['batch_number', 'product__name', 'product__generic_name']
    ordering_fields = ['expiry_date', 'current_stock', 'created_at']

    def get_permissions(self):
        if self.action in ['apply_discount', 'supplier_return', 'dispose_expired']:
            return [IsPharmacistOrAdmin()]
        if self.action in ['list', 'retrieve', 'near_expiry', 'expired']:
            return [IsPharmacyMember()]
        return [IsInventoryStaff()]

    def get_queryset(self):
        return (
            Batch.objects.filter(product__pharmacy=self.request.user.pharmacy)
            .select_related('product')
        )

    @action(detail=False, methods=['get'], url_path='near-expiry')
    def near_expiry(self, request):
        try:
            days = int(request.query_params.get('days', 90))
        except (TypeError, ValueError):
            return Response({'error': 'days parameter must be an integer.'}, status=status.HTTP_400_BAD_REQUEST)
        days = max(1, min(days, 730))
        today = date.today()
        threshold_date = today + timedelta(days=days)

        batches = self.get_queryset().filter(
            expiry_date__gt=today,
            expiry_date__lte=threshold_date,
            current_stock__gt=0
        ).order_by('expiry_date')

        serializer = self.get_serializer(batches, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'], url_path='expired')
    def expired(self, request):
        today = date.today()
        batches = self.get_queryset().filter(
            expiry_date__lte=today,
            current_stock__gt=0
        ).order_by('expiry_date')

        serializer = self.get_serializer(batches, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='apply-discount')
    @transaction.atomic
    def apply_discount(self, request, pk=None):
        """
        Persists a near-expiry clearance discount on Batch.sale_rate and logs an audit note.
        """
        batch = Batch.objects.select_for_update().filter(
            id=pk, product__pharmacy=request.user.pharmacy
        ).first()
        if not batch:
            return Response({'error': 'Batch not found.'}, status=status.HTTP_404_NOT_FOUND)
        if batch.is_expired:
            return Response({'error': 'Expired batches cannot be discounted for sale.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            pct = Decimal(str(request.data.get('discount_percent', 20)))
        except Exception:
            return Response({'error': 'Invalid discount_percent value.'}, status=status.HTTP_400_BAD_REQUEST)

        if pct <= 0 or pct > 90:
            return Response({'error': 'discount_percent must be between 1 and 90.'}, status=status.HTTP_400_BAD_REQUEST)

        base_price = batch.mrp if batch.mrp > 0 else batch.sale_rate
        new_rate = (base_price * (Decimal('100') - pct) / Decimal('100')).quantize(
            Decimal('0.01'), rounding=ROUND_HALF_UP
        )
        old_rate = batch.sale_rate
        batch.sale_rate = new_rate
        batch.save(update_fields=['sale_rate', 'updated_at'])

        StockMovement.objects.create(
            batch=batch,
            movement_type=StockMovement.MovementType.ADJUSTMENT,
            quantity=0,
            balance_after=batch.current_stock,
            reference_id=f"DISC-{batch.batch_number}",
            notes=f"Clearance {pct}% discount applied (sale_rate {old_rate} -> {new_rate})",
            created_by=request.user,
        )
        return Response({
            'message': f'{pct}% clearance discount persisted for Batch {batch.batch_number}.',
            'batch': BatchSerializer(batch).data,
        })

    @action(detail=True, methods=['post'], url_path='supplier-return')
    @transaction.atomic
    def supplier_return(self, request, pk=None):
        """
        Processes a persisted supplier return (Debit Note) by decrementing stock and logging PURCHASE_RETURN.
        """
        batch = Batch.objects.select_for_update().filter(
            id=pk, product__pharmacy=request.user.pharmacy
        ).first()
        if not batch:
            return Response({'error': 'Batch not found.'}, status=status.HTTP_404_NOT_FOUND)
        if batch.current_stock <= 0:
            return Response({'error': 'No remaining stock in this batch to return.'}, status=status.HTTP_400_BAD_REQUEST)

        qty = request.data.get('quantity', batch.current_stock)
        try:
            qty = int(qty)
        except (TypeError, ValueError):
            return Response({'error': 'Quantity must be an integer.'}, status=status.HTTP_400_BAD_REQUEST)

        if qty <= 0 or qty > batch.current_stock:
            return Response(
                {'error': f'Return quantity must be between 1 and {batch.current_stock}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return_note_id = f"DN-{date.today().strftime('%Y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
        credit_amount = (batch.purchase_rate * qty).quantize(Decimal('0.01'))
        batch.current_stock -= qty
        batch.save(update_fields=['current_stock', 'updated_at'])

        StockMovement.objects.create(
            batch=batch,
            movement_type=StockMovement.MovementType.PURCHASE_RETURN,
            quantity=-qty,
            balance_after=batch.current_stock,
            reference_id=return_note_id,
            notes=request.data.get('notes') or f"Near-expiry supplier return note ({batch.days_until_expiry}d left)",
            created_by=request.user,
        )

        return Response({
            'message': f'Debit Note {return_note_id} created for {qty} units of {batch.batch_number}.',
            'return_note_id': return_note_id,
            'returned_quantity': qty,
            'credit_amount': float(credit_amount),
            'batch': BatchSerializer(batch).data,
        })

    @action(detail=True, methods=['post'], url_path='dispose-expired')
    @transaction.atomic
    def dispose_expired(self, request, pk=None):
        """Removes expired stock safely from active inventory into EXPIRED_DISPOSAL ledger."""
        batch = Batch.objects.select_for_update().filter(
            id=pk, product__pharmacy=request.user.pharmacy
        ).first()
        if not batch:
            return Response({'error': 'Batch not found.'}, status=status.HTTP_404_NOT_FOUND)
        if not batch.is_expired:
            return Response({'error': 'Only expired batches can be disposed via this endpoint.'}, status=status.HTTP_400_BAD_REQUEST)
        if batch.current_stock <= 0:
            return Response({'error': 'Batch stock is already 0.'}, status=status.HTTP_400_BAD_REQUEST)

        qty = batch.current_stock
        ref_id = f"DISP-{date.today().strftime('%Y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
        batch.current_stock = 0
        batch.save(update_fields=['current_stock', 'updated_at'])

        StockMovement.objects.create(
            batch=batch,
            movement_type=StockMovement.MovementType.EXPIRED_DISPOSAL,
            quantity=-qty,
            balance_after=0,
            reference_id=ref_id,
            notes=request.data.get('notes') or 'Pharmacist expired stock disposal',
            created_by=request.user,
        )
        return Response({'message': f'Disposed {qty} expired units ({ref_id}).', 'batch': BatchSerializer(batch).data})


class StockMovementViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Read-only audit endpoint for tenant-scoped stock movement history.
    """
    serializer_class = StockMovementSerializer
    permission_classes = [IsInventoryStaff]
    filter_backends = [filters.OrderingFilter]
    ordering = ['-created_at']

    def get_queryset(self):
        return (
            StockMovement.objects.filter(batch__product__pharmacy=self.request.user.pharmacy)
            .select_related('batch', 'batch__product', 'created_by')
        )


class DashboardSummaryView(APIView):
    """
    GET /api/inventory/dashboard-summary/
    Live tenant-scoped financial KPIs, 7-day sales trend, real batch composition, and expiry proposals.
    """
    permission_classes = [IsPharmacistOrAdmin]

    def get(self, request):
        from sales.models import SalesOrder

        pharmacy = request.user.pharmacy
        today = timezone.localdate()
        yesterday = today - timedelta(days=1)
        ninety_days = today + timedelta(days=90)
        thirty_days = today + timedelta(days=30)

        batches = Batch.objects.filter(product__pharmacy=pharmacy, current_stock__gt=0).select_related('product')
        safe_batches = batches.filter(expiry_date__gt=ninety_days)
        near_expiry_batches = batches.filter(expiry_date__gt=today, expiry_date__lte=ninety_days).order_by('expiry_date')
        expired_batches = batches.filter(expiry_date__lte=today)

        total_valuation = sum(b.current_stock * b.purchase_rate for b in batches)
        near_expiry_value = sum(b.current_stock * b.purchase_rate for b in near_expiry_batches)
        expired_value = sum(b.current_stock * b.purchase_rate for b in expired_batches)

        safe_units = sum(b.current_stock for b in safe_batches)
        near_expiry_units = sum(b.current_stock for b in near_expiry_batches)
        expired_units = sum(b.current_stock for b in expired_batches)
        total_units = safe_units + near_expiry_units + expired_units

        health_score = round((safe_units / total_units) * 100) if total_units > 0 else 100

        # Sales metrics (today vs yesterday + 7-day daily trend)
        completed_orders = SalesOrder.objects.filter(
            pharmacy=pharmacy,
            status=SalesOrder.Status.COMPLETED
        )
        today_revenue = completed_orders.filter(created_at__date=today).aggregate(total=Sum('total_amount'))['total'] or Decimal('0.00')
        yesterday_revenue = completed_orders.filter(created_at__date=yesterday).aggregate(total=Sum('total_amount'))['total'] or Decimal('0.00')

        if yesterday_revenue > 0:
            revenue_change_pct = float(((today_revenue - yesterday_revenue) / yesterday_revenue * 100).quantize(Decimal('0.1')))
        elif today_revenue > 0:
            revenue_change_pct = 100.0
        else:
            revenue_change_pct = 0.0

        seven_days_ago = today - timedelta(days=6)
        recent_week_orders = completed_orders.filter(created_at__date__gte=seven_days_ago)
        daily_totals = {}
        for order in recent_week_orders.values('created_at__date').annotate(day_sum=Sum('total_amount')):
            daily_totals[order['created_at__date']] = float(order['day_sum'] or 0)

        revenue_trend_7d = []
        for offset in range(6, -1, -1):
            d = today - timedelta(days=offset)
            revenue_trend_7d.append({
                'date': d.isoformat(),
                'label': d.strftime('%d %b'),
                'revenue': daily_totals.get(d, 0.0),
            })

        # Low-stock count
        low_stock_count = sum(1 for p in Product.objects.filter(pharmacy=pharmacy).prefetch_related('batches') if p.total_stock <= p.reorder_level)

        # Actionable Expiry Proposals
        expiry_actions = []
        for b in near_expiry_batches:
            if b.expiry_date <= thirty_days:
                action_text = "Apply 20% counter clearance discount immediately; supplier return window closing."
                urgency = "CRITICAL"
            else:
                action_text = f"Return {b.current_stock} units to supplier for credit note before return window closes."
                urgency = "WARNING"

            expiry_actions.append({
                "batch_id": b.id,
                "product_name": b.product.name,
                "batch_number": b.batch_number,
                "days_left": b.days_until_expiry,
                "stock": b.current_stock,
                "value_at_risk": float(b.current_stock * b.purchase_rate),
                "suggested_action": action_text,
                "urgency": urgency,
            })

        recent_sales = list(
            completed_orders.order_by('-created_at')[:5].values(
                'invoice_number', 'customer__name', 'total_amount', 'payment_method', 'payment_provider', 'created_at'
            )
        )

        return Response({
            "kpis": {
                "today_revenue": float(today_revenue),
                "yesterday_revenue": float(yesterday_revenue),
                "revenue_change_pct": revenue_change_pct,
                "total_inventory_valuation": float(total_valuation),
                "near_expiry_value_at_risk": float(near_expiry_value),
                "expired_stock_value": float(expired_value),
                "total_units": total_units,
                "total_batches": batches.count(),
                "near_expiry_batches": near_expiry_batches.count(),
                "expired_batches": expired_batches.count(),
                "safe_units": safe_units,
                "near_expiry_units": near_expiry_units,
                "expired_units": expired_units,
                "health_score": health_score,
                "low_stock_count": low_stock_count,
            },
            "revenue_trend_7d": revenue_trend_7d,
            "expiry_proposals": expiry_actions,
            "recent_sales": recent_sales,
        })

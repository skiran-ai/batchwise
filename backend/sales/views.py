from decimal import Decimal, ROUND_HALF_UP
from django.db import transaction
from rest_framework import viewsets, status, filters
from rest_framework.decorators import action
from rest_framework.response import Response

from accounts.permissions import IsBillingStaff
from inventory.models import Batch, StockMovement
from .models import Customer, SalesOrder, SalesItem
from .serializers import (
    CustomerSerializer,
    SalesOrderSerializer,
    CheckoutRequestSerializer,
)


class CustomerViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerSerializer
    permission_classes = [IsBillingStaff]
    filter_backends = [filters.SearchFilter]
    search_fields = ['name', 'phone']

    def get_queryset(self):
        return Customer.objects.filter(pharmacy=self.request.user.pharmacy)

    def perform_create(self, serializer):
        serializer.save(pharmacy=self.request.user.pharmacy)


class SalesOrderViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Tenant-scoped sales order history and atomic checkout terminal.
    """
    serializer_class = SalesOrderSerializer
    permission_classes = [IsBillingStaff]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['invoice_number', 'customer__name', 'customer__phone']
    ordering_fields = ['created_at', 'total_amount']

    def get_queryset(self):
        return (
            SalesOrder.objects.filter(pharmacy=self.request.user.pharmacy)
            .prefetch_related('items', 'items__batch', 'items__batch__product')
        )

    @action(detail=False, methods=['post'], url_path='checkout')
    @transaction.atomic
    def checkout(self, request):
        """
        Atomic checkout endpoint:
        Verifies tenant ownership, enforces restricted prescription rules,
        locks batch rows, decrements stock, logs StockMovement, and records invoice.
        """
        serializer = CheckoutRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if not data['items']:
            return Response({'error': 'Cart cannot be empty.'}, status=status.HTTP_400_BAD_REQUEST)

        pharmacy = request.user.pharmacy

        # 1. Customer lookup or creation scoped to this pharmacy
        customer = None
        phone = (data.get('customer_phone') or '').strip()
        name = (data.get('customer_name') or '').strip()
        if phone:
            customer, _ = Customer.objects.get_or_create(
                pharmacy=pharmacy,
                phone=phone,
                defaults={'name': name or 'Walk-in Customer'}
            )
        elif name and name.lower() != 'walk-in customer':
            customer = Customer.objects.create(pharmacy=pharmacy, name=name)

        # 2. Lock tenant-owned batches and validate rules
        items_to_create = []
        restricted_drugs = []
        total_amount = Decimal('0.00')
        invoice_no = SalesOrder.generate_invoice_number()

        for item_data in data['items']:
            batch_id = item_data['batch_id']
            qty = item_data['quantity']

            # Row-level lock scoped strictly to the user's pharmacy
            try:
                batch = Batch.objects.select_for_update().select_related('product').get(
                    id=batch_id,
                    product__pharmacy=pharmacy,
                )
            except Batch.DoesNotExist:
                return Response(
                    {'error': f'Batch with ID {batch_id} not found in your pharmacy inventory.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            if batch.is_expired:
                return Response(
                    {'error': f'Batch {batch.batch_number} for {batch.product.name} expired on {batch.expiry_date} and cannot be sold.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if batch.current_stock < qty:
                return Response(
                    {'error': f'Insufficient stock for {batch.product.name} (Batch: {batch.batch_number}). Available: {batch.current_stock}, Requested: {qty}.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if batch.product.is_restricted:
                restricted_drugs.append(batch.product.name)

            batch.current_stock -= qty
            batch.save()

            StockMovement.objects.create(
                batch=batch,
                movement_type=StockMovement.MovementType.SALE,
                quantity=-qty,
                balance_after=batch.current_stock,
                reference_id=invoice_no,
                created_by=request.user,
                notes="POS Counter Sale"
            )

            subtotal = batch.sale_rate * qty
            total_amount += subtotal

            items_to_create.append({
                'batch': batch,
                'quantity': qty,
                'unit_price': batch.sale_rate,
                'subtotal': subtotal
            })

        # 3. Regulatory compliance: block restricted Rx medicines without Doctor + Rx number
        doctor_name = (data.get('doctor_name') or '').strip()
        prescription_number = (data.get('prescription_number') or '').strip()
        if restricted_drugs and (not doctor_name or not prescription_number):
            # Transaction atomic raises rollback automatically on explicit raise or manual rollback,
            # so call set_rollback before returning 400!
            transaction.set_rollback(True)
            drugs_list = ", ".join(sorted(set(restricted_drugs)))
            return Response(
                {
                    'error': f'Prescription verification required for restricted drug(s): {drugs_list}. Enter Doctor Name and Rx Number.'
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # 4. Enforce cash tender server-side when cash amount is specified
        payment_method = data.get('payment_method', 'CASH')
        cash_tendered = data.get('cash_tendered')
        change_returned = data.get('change_returned')
        if payment_method == SalesOrder.PaymentMethod.CASH and cash_tendered is not None:
            if cash_tendered < total_amount:
                transaction.set_rollback(True)
                return Response(
                    {
                        'error': (
                            f'Cash tendered ({cash_tendered}) cannot be less than '
                            f'the bill total ({total_amount}).'
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            change_returned = (cash_tendered - total_amount).quantize(
                Decimal('0.01'), rounding=ROUND_HALF_UP
            )

        # 5. Extract inclusive tax amount based on store tax_rate
        tax_rate = pharmacy.tax_rate or Decimal('0.00')
        if tax_rate > 0:
            tax_amount = (total_amount * tax_rate / (Decimal('100.00') + tax_rate)).quantize(
                Decimal('0.01'), rounding=ROUND_HALF_UP
            )
        else:
            tax_amount = Decimal('0.00')

        order = SalesOrder.objects.create(
            pharmacy=pharmacy,
            invoice_number=invoice_no,
            customer=customer,
            cashier=request.user,
            payment_method=payment_method,
            payment_provider=data.get('payment_provider', ''),
            payment_reference=data.get('payment_reference', ''),
            cash_tendered=cash_tendered,
            change_returned=change_returned,
            tax_amount=tax_amount,
            total_amount=total_amount,
            status=SalesOrder.Status.COMPLETED,
            doctor_name=doctor_name,
            prescription_number=prescription_number
        )

        for item_dict in items_to_create:
            SalesItem.objects.create(order=order, **item_dict)

        return Response(SalesOrderSerializer(order).data, status=status.HTTP_201_CREATED)

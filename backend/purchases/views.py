from decimal import Decimal, InvalidOperation
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.dateparse import parse_date
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response

from accounts.permissions import IsInventoryStaff, IsPharmacistOrAdmin
from .models import Supplier, PurchaseBill, PurchaseItem
from .serializers import SupplierSerializer, PurchaseBillSerializer


class SupplierViewSet(viewsets.ModelViewSet):
    serializer_class = SupplierSerializer
    permission_classes = [IsInventoryStaff]

    def get_queryset(self):
        return Supplier.objects.filter(pharmacy=self.request.user.pharmacy)

    def perform_create(self, serializer):
        serializer.save(pharmacy=self.request.user.pharmacy)


class PurchaseBillViewSet(viewsets.ModelViewSet):
    serializer_class = PurchaseBillSerializer

    def get_permissions(self):
        if self.action == 'approve':
            return [IsPharmacistOrAdmin()]
        return [IsInventoryStaff()]

    def get_queryset(self):
        return (
            PurchaseBill.objects.filter(pharmacy=self.request.user.pharmacy)
            .prefetch_related('items', 'items__product', 'supplier')
        )

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user, pharmacy=self.request.user.pharmacy)

    @action(detail=True, methods=['patch'], url_path='update-items')
    @transaction.atomic
    def update_items(self, request, pk=None):
        """
        Allows inventory staff / pharmacists to correct AI-extracted DRAFT item fields before approval.
        """
        bill = self.get_object()
        if bill.status != PurchaseBill.Status.DRAFT:
            return Response(
                {'error': 'Only DRAFT bills can be edited before approval.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        items_payload = request.data.get('items', [])
        if not isinstance(items_payload, list):
            return Response({'error': 'items must be a list.'}, status=status.HTTP_400_BAD_REQUEST)
        item_map = {item.id: item for item in bill.items.all()}

        try:
            for entry in items_payload:
                item_obj = item_map.get(entry.get('id'))
                if not item_obj:
                    continue
                if 'batch_number' in entry:
                    item_obj.batch_number = str(entry['batch_number']).strip() or item_obj.batch_number
                if 'expiry_date' in entry:
                    parsed_exp = parse_date(str(entry['expiry_date']))
                    if not parsed_exp:
                        return Response({'error': 'Invalid expiry_date format (expected YYYY-MM-DD).'}, status=status.HTTP_400_BAD_REQUEST)
                    item_obj.expiry_date = parsed_exp
                if 'quantity' in entry:
                    qty = int(entry['quantity'])
                    if qty < 1:
                        return Response({'error': 'Quantity must be at least 1.'}, status=status.HTTP_400_BAD_REQUEST)
                    item_obj.quantity = qty
                if 'purchase_rate' in entry:
                    prate = Decimal(str(entry['purchase_rate']))
                    if prate < 0:
                        return Response({'error': 'purchase_rate cannot be negative.'}, status=status.HTTP_400_BAD_REQUEST)
                    item_obj.purchase_rate = prate
                if 'mrp' in entry:
                    mrp_val = Decimal(str(entry['mrp']))
                    if mrp_val < 0:
                        return Response({'error': 'mrp cannot be negative.'}, status=status.HTTP_400_BAD_REQUEST)
                    item_obj.mrp = mrp_val
                if 'sale_rate' in entry:
                    srate = Decimal(str(entry['sale_rate']))
                    if srate < 0:
                        return Response({'error': 'sale_rate cannot be negative.'}, status=status.HTTP_400_BAD_REQUEST)
                    item_obj.sale_rate = srate
                item_obj.subtotal = item_obj.purchase_rate * item_obj.quantity
                item_obj.save()
        except (ValueError, InvalidOperation, TypeError):
            transaction.set_rollback(True)
            return Response({'error': 'Invalid numeric value in draft line items.'}, status=status.HTTP_400_BAD_REQUEST)

        bill.total_amount = sum((i.subtotal for i in bill.items.all()), Decimal('0.00'))
        bill.save(update_fields=['total_amount'])
        return Response(PurchaseBillSerializer(bill).data)

    @action(detail=True, methods=['post'], url_path='approve')
    def approve(self, request, pk=None):
        """
        Human-in-the-Loop Approval Gate:
        Pharmacist or Admin commits drafted bill into active pharmacy batches.
        """
        bill = self.get_object()
        try:
            bill.approve_bill(user=request.user)
            return Response(
                {'message': f'Bill #{bill.invoice_number} approved. Batches and stock successfully updated!'},
                status=status.HTTP_200_OK
            )
        except ValidationError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

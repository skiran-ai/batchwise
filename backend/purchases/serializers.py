from rest_framework import serializers
from .models import Supplier, PurchaseBill, PurchaseItem
from inventory.models import Product


class SupplierSerializer(serializers.ModelSerializer):
    class Meta:
        model = Supplier
        fields = ['id', 'name', 'contact_person', 'phone', 'email', 'gstin', 'address', 'is_active']


class PurchaseItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)

    class Meta:
        model = PurchaseItem
        fields = [
            'id', 
            'product', 
            'product_name', 
            'batch_number', 
            'expiry_date', 
            'quantity', 
            'purchase_rate', 
            'mrp', 
            'sale_rate', 
            'subtotal'
        ]


class PurchaseBillSerializer(serializers.ModelSerializer):
    items = PurchaseItemSerializer(many=True)
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)
    approved_by_username = serializers.CharField(source='approved_by.username', read_only=True)

    class Meta:
        model = PurchaseBill
        fields = [
            'id', 
            'supplier', 
            'supplier_name', 
            'invoice_number', 
            'invoice_date', 
            'total_amount', 
            'status', 
            'is_ai_drafted', 
            'bill_image', 
            'ai_confidence', 
            'created_by_username', 
            'approved_by_username', 
            'created_at', 
            'approved_at', 
            'items'
        ]

    def create(self, validated_data):
        """Creates a purchase bill along with its nested line items in DRAFT state."""
        items_data = validated_data.pop('items')
        bill = PurchaseBill.objects.create(**validated_data)
        total = 0
        for item in items_data:
            item_obj = PurchaseItem.objects.create(bill=bill, **item)
            total += item_obj.subtotal
        bill.total_amount = total
        bill.save()
        return bill
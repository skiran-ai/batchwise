from rest_framework import serializers
from .models import Customer, SalesOrder, SalesItem
from inventory.models import Batch


class CustomerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = ['id', 'name', 'phone', 'email', 'created_at']


class SalesItemSerializer(serializers.ModelSerializer):
    batch_number = serializers.CharField(source='batch.batch_number', read_only=True)
    product_name = serializers.CharField(source='batch.product.name', read_only=True)

    class Meta:
        model = SalesItem
        fields = ['id', 'batch', 'product_name', 'batch_number', 'quantity', 'unit_price', 'subtotal']


class SalesOrderSerializer(serializers.ModelSerializer):
    items = SalesItemSerializer(many=True, read_only=True)
    cashier_username = serializers.CharField(source='cashier.username', read_only=True)
    customer_name = serializers.CharField(source='customer.name', read_only=True)

    class Meta:
        model = SalesOrder
        fields = [
            'id', 
            'invoice_number', 
            'customer', 
            'customer_name', 
            'cashier_username', 
            'payment_method',
            'payment_provider',
            'payment_reference',
            'cash_tendered',
            'change_returned',
            'tax_amount',
            'total_amount', 
            'status', 
            'doctor_name', 
            'prescription_number', 
            'items', 
            'created_at'
        ]


class CheckoutItemInputSerializer(serializers.Serializer):
    batch_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1)


class CheckoutRequestSerializer(serializers.Serializer):
    customer_phone = serializers.CharField(required=False, allow_blank=True)
    customer_name = serializers.CharField(required=False, allow_blank=True)
    payment_method = serializers.ChoiceField(choices=SalesOrder.PaymentMethod.choices, default='CASH')
    payment_provider = serializers.CharField(required=False, allow_blank=True, default='')
    payment_reference = serializers.CharField(required=False, allow_blank=True, default='')
    cash_tendered = serializers.DecimalField(max_digits=12, decimal_places=2, required=False, allow_null=True)
    change_returned = serializers.DecimalField(max_digits=12, decimal_places=2, required=False, allow_null=True)
    doctor_name = serializers.CharField(required=False, allow_blank=True)
    prescription_number = serializers.CharField(required=False, allow_blank=True)
    items = CheckoutItemInputSerializer(many=True)
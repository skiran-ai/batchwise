from datetime import date
from rest_framework import serializers
from .models import Product, Batch, StockMovement


class BatchSerializer(serializers.ModelSerializer):
    is_expired = serializers.BooleanField(read_only=True)
    days_until_expiry = serializers.IntegerField(read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    generic_name = serializers.CharField(source='product.generic_name', read_only=True)
    composition = serializers.CharField(source='product.composition', read_only=True)
    is_restricted = serializers.BooleanField(source='product.is_restricted', read_only=True)

    class Meta:
        model = Batch
        fields = [
            'id',
            'product',
            'product_name',
            'generic_name',
            'composition',
            'is_restricted',
            'batch_number',
            'expiry_date',
            'purchase_rate',
            'mrp',
            'sale_rate',
            'current_stock',
            'is_expired',
            'days_until_expiry'
        ]


class ProductSerializer(serializers.ModelSerializer):
    total_stock = serializers.IntegerField(read_only=True)
    batches = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            'id',
            'name',
            'generic_name',
            'composition',
            'category',
            'is_restricted',
            'reorder_level',
            'unit',
            'total_stock',
            'batches'
        ]

    def get_batches(self, obj):
        # Enforce FEFO ordering and exclude expired stock from sellable POS batches
        available_batches = obj.batches.filter(
            current_stock__gt=0,
            expiry_date__gt=date.today()
        ).order_by('expiry_date')
        return BatchSerializer(available_batches, many=True).data


class StockMovementSerializer(serializers.ModelSerializer):
    batch_number = serializers.CharField(source='batch.batch_number', read_only=True)
    product_name = serializers.CharField(source='batch.product.name', read_only=True)
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)

    class Meta:
        model = StockMovement
        fields = [
            'id',
            'batch',
            'product_name',
            'batch_number',
            'movement_type',
            'quantity',
            'balance_after',
            'reference_id',
            'notes',
            'created_by_username',
            'created_at'
        ]

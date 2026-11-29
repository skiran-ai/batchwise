import logging
import os
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import JSONParser, MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.permissions import IsInventoryStaff
from inventory.models import Product
from purchases.serializers import PurchaseBillSerializer
from .models import AIUsageLog
from .services import PurchaseBillAgent

logger = logging.getLogger(__name__)
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB limit


class DraftPurchaseBillView(APIView):
    """
    POST /api/ai/draft-purchase-bill/
    Rate-limited and quota-capped per pharmacy workspace to prevent API spend abuse.
    """
    permission_classes = [IsInventoryStaff]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'ai_extract'

    def post(self, request):
        daily_cap = int(os.environ.get('AI_DAILY_LIMIT_PER_PHARMACY', '25'))
        today = timezone.localdate()
        used_today = AIUsageLog.objects.filter(
            pharmacy=request.user.pharmacy,
            created_at__date=today,
        ).count()

        if used_today >= daily_cap:
            return Response(
                {
                    'error': f'Daily AI extraction quota reached ({daily_cap}/day for your workspace). Try again tomorrow or enter bill items manually.'
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        invoice_text = request.data.get('invoice_text', '') or ''
        uploaded_file = request.FILES.get('bill_image')

        if uploaded_file and uploaded_file.size > MAX_UPLOAD_BYTES:
            return Response(
                {'error': 'Invoice file exceeds maximum 10 MB size limit.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not invoice_text.strip() and not uploaded_file:
            return Response(
                {'error': 'Provide invoice text or upload an invoice image/PDF for AI extraction.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        agent = PurchaseBillAgent()
        provider_label = type(agent.provider).__name__
        try:
            draft_bill, audit_warnings = agent.draft_bill_from_input(
                pharmacy=request.user.pharmacy,
                invoice_text=invoice_text,
                user=request.user,
                uploaded_file=uploaded_file,
            )
            AIUsageLog.objects.create(
                pharmacy=request.user.pharmacy,
                user=request.user,
                provider_name=provider_label,
                success=True,
            )
            serializer = PurchaseBillSerializer(draft_bill)
            return Response(
                {
                    'message': 'Bill drafted by AI Agent! Review anomalies and verify before approving.',
                    'draft_bill': serializer.data,
                    'audit_warnings': audit_warnings,
                    'ai_quota': {'used_today': used_today + 1, 'daily_limit': daily_cap},
                },
                status=status.HTTP_201_CREATED
            )
        except Exception:
            logger.exception("AI purchase bill extraction failed for pharmacy %s", request.user.pharmacy_id)
            AIUsageLog.objects.create(
                pharmacy=request.user.pharmacy,
                user=request.user,
                provider_name=provider_label,
                success=False,
            )
            return Response(
                {'error': 'Could not parse this invoice right now. Please verify the text format and try again.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class ReorderSuggestionsView(APIView):
    """
    GET /api/ai/reorder-suggestions/
    Scans tenant inventory for medicines at or below reorder threshold.
    """
    permission_classes = [IsInventoryStaff]

    def get(self, request):
        low_stock_products = []
        for p in Product.objects.filter(pharmacy=request.user.pharmacy).prefetch_related('batches'):
            stock = p.total_stock
            if stock <= p.reorder_level:
                low_stock_products.append({
                    "product_id": p.id,
                    "product_name": p.name,
                    "generic_name": p.generic_name,
                    "current_stock": stock,
                    "reorder_level": p.reorder_level,
                    "suggested_order_quantity": max(1, (p.reorder_level * 2) - stock),
                    "urgency": "CRITICAL" if stock == 0 else "WARNING"
                })
        return Response(low_stock_products)

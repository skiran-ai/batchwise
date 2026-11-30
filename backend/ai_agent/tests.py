from datetime import date, timedelta
from decimal import Decimal
import os
from unittest.mock import patch
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import PharmacyProfile, User
from inventory.models import Product, Batch
from .providers import RuleBasedFallbackProvider


class AIBillIngestionAndAuditTests(APITestCase):
    def setUp(self):
        self.store = PharmacyProfile.objects.create(store_name='AI Pharmacy')
        self.inv_staff = User.objects.create_user(
            username='inv_staff',
            email='inv@aipharm.com',
            password='StrongPassword123',
            role=User.Role.INVENTORY_STAFF,
            pharmacy=self.store,
        )
        self.pharmacist = User.objects.create_user(
            username='pharm_staff',
            email='pharm@aipharm.com',
            password='StrongPassword123',
            role=User.Role.PHARMACIST,
            pharmacy=self.store,
        )
        self.product = Product.objects.create(
            pharmacy=self.store,
            name='Dolo 650',
            generic_name='Paracetamol',
        )
        Batch.objects.create(
            product=self.product,
            batch_number='OLD-01',
            expiry_date=date.today() + timedelta(days=200),
            purchase_rate=Decimal('15.00'),
            mrp=Decimal('32.00'),
            sale_rate=Decimal('30.00'),
            current_stock=10,
        )

    def test_ai_draft_audit_rate_hike_edit_and_pharmacist_approval_gate(self):
        self.client.force_authenticate(user=self.inv_staff)
        raw_invoice = (
            "DISTRIBUTOR: Apollo Distributors\n"
            "INVOICE NO: INV-991\n"
            "1. Dolo 650 BATCH DOL-NEW-1 2028-05-01 50 22.00 32.00 35.00\n"
        )

        with patch('ai_agent.services.get_llm_provider', return_value=RuleBasedFallbackProvider()):
            draft_res = self.client.post(
                '/api/ai/draft-purchase-bill/',
                {'invoice_text': raw_invoice},
                format='json',
            )

        self.assertEqual(draft_res.status_code, status.HTTP_201_CREATED)
        bill_id = draft_res.data['draft_bill']['id']
        warnings = draft_res.data['audit_warnings']
        self.assertEqual(len(warnings), 2)

        item_id = draft_res.data['draft_bill']['items'][0]['id']
        edit_res = self.client.patch(
            f'/api/purchases/bills/{bill_id}/update-items/',
            {'items': [{'id': item_id, 'sale_rate': '30.00', 'quantity': 60}]},
            format='json',
        )
        self.assertEqual(edit_res.status_code, status.HTTP_200_OK)
        self.assertEqual(edit_res.data['items'][0]['quantity'], 60)

        # Invalid date returns clean 400 (never 500)
        bad_edit = self.client.patch(
            f'/api/purchases/bills/{bill_id}/update-items/',
            {'items': [{'id': item_id, 'expiry_date': 'not-a-date'}]},
            format='json',
        )
        self.assertEqual(bad_edit.status_code, status.HTTP_400_BAD_REQUEST)

        self.assertEqual(
            self.client.post(f'/api/purchases/bills/{bill_id}/approve/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.pharmacist)
        app_res = self.client.post(f'/api/purchases/bills/{bill_id}/approve/')
        self.assertEqual(app_res.status_code, status.HTTP_200_OK)
        new_batch = Batch.objects.get(product=self.product, batch_number='DOL-NEW-1')
        self.assertEqual(new_batch.current_stock, 60)
        self.assertEqual(new_batch.sale_rate, Decimal('30.00'))

    def test_ai_daily_usage_quota_blocks_exceeding_workspace_cap(self):
        self.client.force_authenticate(user=self.inv_staff)
        raw_invoice = "DISTRIBUTOR: Apollo\nINVOICE NO: INV-QUOTA\n1. Dolo 650 BATCH Q-1 2028-05-01 10 20.00 32.00 30.00\n"

        with patch.dict(os.environ, {'AI_DAILY_LIMIT_PER_PHARMACY': '1'}), patch(
            'ai_agent.services.get_llm_provider', return_value=RuleBasedFallbackProvider()
        ):
            first = self.client.post('/api/ai/draft-purchase-bill/', {'invoice_text': raw_invoice}, format='json')
            self.assertEqual(first.status_code, status.HTTP_201_CREATED)

            second = self.client.post('/api/ai/draft-purchase-bill/', {'invoice_text': raw_invoice}, format='json')
            self.assertEqual(second.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_unstructured_upload_or_non_iso_date_warns_cleanly_without_500(self):
        self.client.force_authenticate(user=self.inv_staff)
        mock_payload = {
            'supplier_name': 'Safe Supplier',
            'invoice_number': 'INV-DATE-1',
            'invoice_date': '30/11/2026',
            'items': [],
        }
        with patch('ai_agent.providers.RuleBasedFallbackProvider.extract_bill_data', return_value=mock_payload), patch(
            'ai_agent.services.get_llm_provider', return_value=RuleBasedFallbackProvider()
        ):
            res = self.client.post('/api/ai/draft-purchase-bill/', {'invoice_text': 'unstructured receipt scan'}, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(len(res.data['audit_warnings']) >= 1)
        self.assertEqual(res.data['draft_bill']['invoice_date'], '2026-11-30')

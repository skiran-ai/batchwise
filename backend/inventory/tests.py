from datetime import date, timedelta
from decimal import Decimal
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import PharmacyProfile, User
from .models import Product, Batch, StockMovement


class TenantIsolationAndClinicalActionsTests(APITestCase):
    def setUp(self):
        self.store_a = PharmacyProfile.objects.create(store_name='Store A')
        self.store_b = PharmacyProfile.objects.create(store_name='Store B')

        self.pharm_a = User.objects.create_user(
            username='pharm_a',
            email='pa@storea.com',
            password='StrongPassword123',
            role=User.Role.PHARMACIST,
            pharmacy=self.store_a,
        )
        self.cashier_a = User.objects.create_user(
            username='cashier_a',
            email='ca@storea.com',
            password='StrongPassword123',
            role=User.Role.COUNTER_STAFF,
            pharmacy=self.store_a,
        )
        self.admin_b = User.objects.create_user(
            username='admin_b',
            email='ab@storeb.com',
            password='StrongPassword123',
            role=User.Role.ADMIN,
            pharmacy=self.store_b,
        )

        self.prod_a = Product.objects.create(
            pharmacy=self.store_a,
            name='Dolo 650',
            generic_name='Paracetamol',
        )
        self.near_batch_a = Batch.objects.create(
            product=self.prod_a,
            batch_number='A-NEAR-01',
            expiry_date=date.today() + timedelta(days=25),
            purchase_rate=Decimal('20.00'),
            mrp=Decimal('40.00'),
            sale_rate=Decimal('38.00'),
            current_stock=50,
        )
        self.exp_batch_a = Batch.objects.create(
            product=self.prod_a,
            batch_number='A-EXP-01',
            expiry_date=date.today() - timedelta(days=2),
            purchase_rate=Decimal('20.00'),
            mrp=Decimal('40.00'),
            sale_rate=Decimal('38.00'),
            current_stock=10,
        )

    def test_tenant_isolation_hides_store_a_products_from_store_b(self):
        # Unauthenticated rejected completely
        self.assertEqual(self.client.get('/api/inventory/products/').status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.admin_b)
        res_products = self.client.get('/api/inventory/products/')
        self.assertEqual(res_products.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_products.data), 0)

        res_dash = self.client.get('/api/inventory/dashboard-summary/')
        self.assertEqual(res_dash.status_code, status.HTTP_200_OK)
        self.assertEqual(res_dash.data['kpis']['total_batches'], 0)
        self.assertEqual(res_dash.data['kpis']['health_score'], 100)

    def test_pharmacist_discount_supplier_return_and_expired_disposal_persist(self):
        # Counter staff cannot trigger pharmacist clinical actions
        self.client.force_authenticate(user=self.cashier_a)
        self.assertEqual(
            self.client.post(f'/api/inventory/batches/{self.near_batch_a.id}/apply-discount/', {'discount_percent': 20}).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Pharmacist applies 20% clearance discount -> persisted from MRP (40.00 -> 32.00)
        self.client.force_authenticate(user=self.pharm_a)
        disc = self.client.post(
            f'/api/inventory/batches/{self.near_batch_a.id}/apply-discount/',
            {'discount_percent': 20},
            format='json',
        )
        self.assertEqual(disc.status_code, status.HTTP_200_OK)
        self.near_batch_a.refresh_from_db()
        self.assertEqual(self.near_batch_a.sale_rate, Decimal('32.00'))

        # Pharmacist issues Supplier Return Note -> decrements stock & logs PURCHASE_RETURN
        ret = self.client.post(
            f'/api/inventory/batches/{self.near_batch_a.id}/supplier-return/',
            {'quantity': 20},
            format='json',
        )
        self.assertEqual(ret.status_code, status.HTTP_200_OK)
        self.assertEqual(ret.data['credit_amount'], 400.0)
        self.near_batch_a.refresh_from_db()
        self.assertEqual(self.near_batch_a.current_stock, 30)
        self.assertTrue(StockMovement.objects.filter(batch=self.near_batch_a, movement_type='PURCHASE_RETURN').exists())

        # Pharmacist disposes expired batch -> stock becomes 0
        disp = self.client.post(
            f'/api/inventory/batches/{self.exp_batch_a.id}/dispose-expired/',
            {},
            format='json',
        )
        self.assertEqual(disp.status_code, status.HTTP_200_OK)
        self.exp_batch_a.refresh_from_db()
        self.assertEqual(self.exp_batch_a.current_stock, 0)

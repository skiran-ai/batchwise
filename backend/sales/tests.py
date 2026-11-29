from datetime import date, timedelta
from decimal import Decimal
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import PharmacyProfile, User
from inventory.models import Product, Batch
from .models import SalesOrder


class MultiTenantCheckoutAndComplianceTests(APITestCase):
    def setUp(self):
        self.store_a = PharmacyProfile.objects.create(store_name='Store A', tax_rate=Decimal('5.00'))
        self.store_b = PharmacyProfile.objects.create(store_name='Store B', tax_rate=Decimal('12.00'))

        self.cashier_a = User.objects.create_user(
            username='cashier_a',
            email='ca@storea.com',
            password='StrongPassword123',
            role=User.Role.COUNTER_STAFF,
            pharmacy=self.store_a,
        )
        self.cashier_b = User.objects.create_user(
            username='cashier_b',
            email='cb@storeb.com',
            password='StrongPassword123',
            role=User.Role.COUNTER_STAFF,
            pharmacy=self.store_b,
        )

        self.prod_otc = Product.objects.create(
            pharmacy=self.store_a,
            name='Dolo 650',
            generic_name='Paracetamol',
            is_restricted=False,
        )
        self.prod_rx = Product.objects.create(
            pharmacy=self.store_a,
            name='Augmentin 625',
            generic_name='Amoxicillin + Clavulanic Acid',
            is_restricted=True,
        )
        self.valid_batch = Batch.objects.create(
            product=self.prod_otc,
            batch_number='DOL-VALID-01',
            expiry_date=date.today() + timedelta(days=180),
            purchase_rate=Decimal('20.00'),
            mrp=Decimal('35.00'),
            sale_rate=Decimal('30.00'),
            current_stock=20,
        )
        self.rx_batch = Batch.objects.create(
            product=self.prod_rx,
            batch_number='AUG-RX-01',
            expiry_date=date.today() + timedelta(days=180),
            purchase_rate=Decimal('140.00'),
            mrp=Decimal('200.00'),
            sale_rate=Decimal('180.00'),
            current_stock=10,
        )
        self.expired_batch = Batch.objects.create(
            product=self.prod_otc,
            batch_number='DOL-EXP-01',
            expiry_date=date.today() - timedelta(days=1),
            purchase_rate=Decimal('20.00'),
            mrp=Decimal('35.00'),
            sale_rate=Decimal('30.00'),
            current_stock=10,
        )
        self.checkout_url = '/api/sales/orders/checkout/'

    def test_cross_tenant_batch_sale_is_blocked(self):
        self.client.force_authenticate(user=self.cashier_b)
        res = self.client.post(
            self.checkout_url,
            {
                'payment_method': 'CASH',
                'items': [{'batch_id': self.valid_batch.id, 'quantity': 1}],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.valid_batch.refresh_from_db()
        self.assertEqual(self.valid_batch.current_stock, 20)

    def test_restricted_drug_requires_doctor_and_rx_number(self):
        self.client.force_authenticate(user=self.cashier_a)
        missing_rx = self.client.post(
            self.checkout_url,
            {
                'payment_method': 'CARD',
                'items': [{'batch_id': self.rx_batch.id, 'quantity': 1}],
            },
            format='json',
        )
        self.assertEqual(missing_rx.status_code, status.HTTP_400_BAD_REQUEST)
        # Stock must be rolled back atomically
        self.rx_batch.refresh_from_db()
        self.assertEqual(self.rx_batch.current_stock, 10)

        with_rx = self.client.post(
            self.checkout_url,
            {
                'payment_method': 'CARD',
                'doctor_name': 'Dr. Nair',
                'prescription_number': 'RX-9901',
                'items': [{'batch_id': self.rx_batch.id, 'quantity': 1}],
            },
            format='json',
        )
        self.assertEqual(with_rx.status_code, status.HTTP_201_CREATED)
        self.assertEqual(with_rx.data['doctor_name'], 'Dr. Nair')
        self.rx_batch.refresh_from_db()
        self.assertEqual(self.rx_batch.current_stock, 9)

    def test_upi_gpay_cash_change_and_expired_block(self):
        self.client.force_authenticate(user=self.cashier_a)
        upi_res = self.client.post(
            self.checkout_url,
            {
                'customer_name': 'Anoop',
                'payment_method': 'UPI',
                'payment_provider': 'GPay',
                'payment_reference': '432198765432',
                'items': [{'batch_id': self.valid_batch.id, 'quantity': 2}],
            },
            format='json',
        )
        self.assertEqual(upi_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(upi_res.data['payment_provider'], 'GPay')
        self.assertEqual(Decimal(upi_res.data['total_amount']), Decimal('60.00'))
        self.assertEqual(Decimal(upi_res.data['tax_amount']), Decimal('2.86'))

        cash_res = self.client.post(
            self.checkout_url,
            {
                'payment_method': 'CASH',
                'cash_tendered': '100.00',
                'change_returned': '40.00',
                'items': [{'batch_id': self.valid_batch.id, 'quantity': 2}],
            },
            format='json',
        )
        self.assertEqual(cash_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Decimal(cash_res.data['change_returned']), Decimal('40.00'))

        exp_res = self.client.post(
            self.checkout_url,
            {
                'payment_method': 'UPI',
                'items': [{'batch_id': self.expired_batch.id, 'quantity': 1}],
            },
            format='json',
        )
        self.assertEqual(exp_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(SalesOrder.objects.filter(pharmacy=self.store_a).count(), 2)

        # Insufficient cash tender must be rejected with full atomic stock rollback
        self.valid_batch.refresh_from_db()
        stock_before = self.valid_batch.current_stock
        low_cash_res = self.client.post(
            self.checkout_url,
            {
                'payment_method': 'CASH',
                'cash_tendered': '10.00',
                'items': [{'batch_id': self.valid_batch.id, 'quantity': 2}],
            },
            format='json',
        )
        self.assertEqual(low_cash_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.valid_batch.refresh_from_db()
        self.assertEqual(self.valid_batch.current_stock, stock_before)

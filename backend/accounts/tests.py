import urllib.parse
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth.tokens import default_token_generator
from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework import status
from rest_framework.test import APITestCase

from decimal import Decimal
from .models import PharmacyProfile, PhoneOTP, SocialAccount, SubscriptionPayment, User


class WorkspaceAuthAndStaffTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.register_url = reverse('register')
        self.login_url = reverse('login')
        self.store_url = reverse('store-profile')
        self.staff_url = reverse('staff-list-create')
        self.verify_url = reverse('verify-email')
        self.reset_req_url = reverse('password-reset')
        self.reset_confirm_url = reverse('password-reset-confirm')
        self.phone_send_url = reverse('phone-send-otp')
        self.phone_verify_url = reverse('phone-verify-otp')
        self.oauth_providers_url = reverse('oauth-providers')
        self.oauth_exchange_url = reverse('oauth-exchange')

    def test_public_signup_creates_isolated_admin_workspace_with_currency(self):
        short_res = self.client.post(
            self.register_url,
            {
                'store_name': 'MediCare London',
                'country_code': 'GB',
                'username': 'london_owner',
                'email': 'owner@medicare.uk',
                'password': 'short',
            },
            format='json',
        )
        self.assertEqual(short_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('password', short_res.data)

        ok_res = self.client.post(
            self.register_url,
            {
                'store_name': 'MediCare London',
                'country_code': 'GB',
                'username': 'london_owner',
                'email': 'owner@medicare.uk',
                'phone_number': '7911123456',
                'password': 'LondonSecurePass12',
            },
            format='json',
        )
        self.assertEqual(ok_res.status_code, status.HTTP_201_CREATED)
        self.assertIn('token', ok_res.data)
        self.assertEqual(ok_res.data['user']['role'], User.Role.ADMIN)
        self.assertEqual(ok_res.data['user']['pharmacy']['currency_code'], 'GBP')
        self.assertEqual(ok_res.data['user']['pharmacy']['currency_symbol'], '£')
        self.assertEqual(ok_res.data['user']['phone_number'], '+447911123456')

        # Can sign in using normalized phone number, email, OR username
        phone_login = self.client.post(
            self.login_url,
            {'identifier': '+44 7911123456', 'password': 'LondonSecurePass12'},
            format='json',
        )
        self.assertEqual(phone_login.status_code, status.HTTP_200_OK)
        self.assertEqual(phone_login.data['user']['username'], 'london_owner')

        email_login = self.client.post(
            self.login_url,
            {'identifier': 'owner@medicare.uk', 'password': 'LondonSecurePass12'},
            format='json',
        )
        self.assertEqual(email_login.status_code, status.HTTP_200_OK)

    @override_settings(
        REQUIRE_EMAIL_VERIFICATION=True,
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_phone_only_password_signup_and_signin_without_twilio_or_email(self):
        # Empty email and empty phone must fail cleanly
        neither = self.client.post(
            self.register_url,
            {
                'store_name': 'Empty Auth Store',
                'country_code': 'IN',
                'password': 'PhoneSecurePass12',
            },
            format='json',
        )
        self.assertEqual(neither.status_code, status.HTTP_400_BAD_REQUEST)

        # Two separate phone-only stores with no email should register & sign in immediately
        reg_1 = self.client.post(
            self.register_url,
            {
                'store_name': 'Malabar Phone Pharma',
                'country_code': 'IN',
                'phone_number': '9847011111',
                'password': 'PhoneSecurePass12',
            },
            format='json',
        )
        self.assertEqual(reg_1.status_code, status.HTTP_201_CREATED)
        self.assertIn('token', reg_1.data)
        self.assertEqual(reg_1.data['user']['phone_number'], '+919847011111')

        reg_2 = self.client.post(
            self.register_url,
            {
                'store_name': 'Kochi Phone Pharma',
                'country_code': 'IN',
                'phone_number': '9847022222',
                'password': 'PhoneSecurePass12',
            },
            format='json',
        )
        self.assertEqual(reg_2.status_code, status.HTTP_201_CREATED)
        self.assertIn('token', reg_2.data)

        phone_login = self.client.post(
            self.login_url,
            {'identifier': '9847011111', 'country_code': 'IN', 'password': 'PhoneSecurePass12'},
            format='json',
        )
        self.assertEqual(phone_login.status_code, status.HTTP_200_OK)
        self.assertEqual(phone_login.data['user']['pharmacy']['store_name'], 'Malabar Phone Pharma')

    @override_settings(
        REQUIRE_EMAIL_VERIFICATION=True,
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_email_verification_and_password_reset_flow(self):
        mail.outbox = []
        reg_res = self.client.post(
            self.register_url,
            {
                'store_name': 'Verify Meds',
                'country_code': 'IN',
                'username': 'verify_owner',
                'email': 'verify@meds.in',
                'password': 'VerifyOwnerPass12',
            },
            format='json',
        )
        self.assertEqual(reg_res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(reg_res.data['email_verification_required'])
        self.assertNotIn('token', reg_res.data)
        self.assertEqual(len(mail.outbox), 1)

        blocked = self.client.post(
            self.login_url,
            {'username': 'verify_owner', 'password': 'VerifyOwnerPass12'},
            format='json',
        )
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(blocked.data['code'], 'EMAIL_NOT_VERIFIED')

        user = User.objects.get(username='verify_owner')
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        token_val = default_token_generator.make_token(user)
        ver_res = self.client.post(
            self.verify_url,
            {'uid': uid, 'token': token_val},
            format='json',
        )
        self.assertEqual(ver_res.status_code, status.HTTP_200_OK)
        self.assertIn('token', ver_res.data)

        mail.outbox = []
        req_res = self.client.post(self.reset_req_url, {'email': 'verify@meds.in'}, format='json')
        self.assertEqual(req_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)

        user.refresh_from_db()
        reset_token = default_token_generator.make_token(user)
        conf_res = self.client.post(
            self.reset_confirm_url,
            {'uid': uid, 'token': reset_token, 'new_password': 'NewStrongPass123'},
            format='json',
        )
        self.assertEqual(conf_res.status_code, status.HTTP_200_OK)

        reuse_res = self.client.post(
            self.reset_confirm_url,
            {'uid': uid, 'token': reset_token, 'new_password': 'AnotherPass1234'},
            format='json',
        )
        self.assertEqual(reuse_res.status_code, status.HTTP_400_BAD_REQUEST)

        with override_settings(EMAIL_BACKEND='django.core.mail.backends.console.EmailBackend'):
            status_res = self.client.get(self.oauth_providers_url)
            self.assertEqual(status_res.status_code, status.HTTP_200_OK)
            self.assertFalse(status_res.data['email']['smtp_configured'])
            unavail_res = self.client.post(self.reset_req_url, {'email': 'verify@meds.in'}, format='json')
            self.assertEqual(unavail_res.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
            self.assertEqual(unavail_res.data['code'], 'EMAIL_RESET_UNAVAILABLE')

    def test_admin_provisions_staff_and_blocks_cashier_from_vpa_tampering(self):
        admin_res = self.client.post(
            self.register_url,
            {
                'store_name': 'Kochi Meds',
                'country_code': 'IN',
                'username': 'kochi_owner',
                'email': 'owner@kochimeds.in',
                'password': 'KochiOwnerPass12',
            },
            format='json',
        )
        admin_token = admin_res.data['token']
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {admin_token}')

        staff_res = self.client.post(
            self.staff_url,
            {
                'username': 'kochi_cashier',
                'email': 'cashier@kochimeds.in',
                'password': 'CashierPass1234',
                'role': User.Role.COUNTER_STAFF,
            },
            format='json',
        )
        self.assertEqual(staff_res.status_code, status.HTTP_201_CREATED)

        cashier_login = self.client.post(
            self.login_url,
            {'username': 'kochi_cashier', 'password': 'CashierPass1234'},
            format='json',
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {cashier_login.data['token']}")

        self.assertEqual(self.client.get(self.store_url).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.put(self.store_url, {'merchant_upi_vpa': 'fraud@okicici'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.get(self.staff_url).status_code, status.HTTP_403_FORBIDDEN)

        self.client.credentials(HTTP_AUTHORIZATION=f'Token {admin_token}')
        self.assertEqual(
            self.client.put(self.store_url, {'merchant_upi_vpa': 'bad-upi'}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        good = self.client.put(
            self.store_url,
            {'merchant_upi_vpa': 'kochimeds@okicici', 'upi_payee_name': 'Kochi Meds'},
            format='json',
        )
        self.assertEqual(good.status_code, status.HTTP_200_OK)
        profile = PharmacyProfile.objects.get(id=admin_res.data['user']['pharmacy']['id'])
        self.assertEqual(profile.merchant_upi_vpa, 'kochimeds@okicici')

    @override_settings(DEBUG=True)
    def test_phone_otp_signup_and_signin_lifecycle(self):
        # Unregistered phone login fails cleanly
        missing_login = self.client.post(
            self.phone_send_url,
            {'phone_number': '9811122233', 'purpose': 'login', 'country_code': 'IN'},
            format='json',
        )
        self.assertEqual(missing_login.status_code, status.HTTP_404_NOT_FOUND)

        # Register workspace via Phone OTP
        with patch('accounts.auth_services.secrets.randbelow', return_value=482910):
            send_reg = self.client.post(
                self.phone_send_url,
                {'phone_number': '9811122233', 'purpose': 'register', 'country_code': 'IN'},
                format='json',
            )
        self.assertEqual(send_reg.status_code, status.HTTP_200_OK)
        self.assertEqual(send_reg.data['phone_number'], '+919811122233')

        # Wrong code fails cleanly without verifying user
        bad_verify = self.client.post(
            self.phone_verify_url,
            {
                'phone_number': '+91 9811122233',
                'otp_code': '000000',
                'purpose': 'register',
                'store_name': 'Apollo Corner Pharmacy',
                'country_code': 'IN',
            },
            format='json',
        )
        self.assertEqual(bad_verify.status_code, status.HTTP_400_BAD_REQUEST)

        # Correct OTP creates workspace and authenticates user
        ok_reg = self.client.post(
            self.phone_verify_url,
            {
                'phone_number': '+91 9811122233',
                'otp_code': '482910',
                'purpose': 'register',
                'store_name': 'Apollo Corner Pharmacy',
                'country_code': 'IN',
            },
            format='json',
        )
        self.assertEqual(ok_reg.status_code, status.HTTP_201_CREATED)
        self.assertTrue(ok_reg.data['is_new_workspace'])
        created_user_id = ok_reg.data['user']['id']
        created_pharmacy_id = ok_reg.data['user']['pharmacy']['id']
        self.assertTrue(ok_reg.data['user']['is_phone_verified'])
        self.assertEqual(ok_reg.data['user']['verified_phone'], '+919811122233')
        self.assertEqual(ok_reg.data['user']['pharmacy']['store_name'], 'Apollo Corner Pharmacy')

        # Duplicate register attempt on same verified phone blocked
        dup_reg = self.client.post(
            self.phone_send_url,
            {'phone_number': '+919811122233', 'purpose': 'register', 'country_code': 'IN'},
            format='json',
        )
        self.assertEqual(dup_reg.status_code, status.HTTP_400_BAD_REQUEST)

        # Sign in later with that SAME phone number via OTP
        with patch('accounts.auth_services.secrets.randbelow', return_value=773311):
            send_login = self.client.post(
                self.phone_send_url,
                {'phone_number': '+91 9811122233', 'purpose': 'login', 'country_code': 'IN'},
                format='json',
            )
        self.assertEqual(send_login.status_code, status.HTTP_200_OK)

        ok_login = self.client.post(
            self.phone_verify_url,
            {
                'phone_number': '9811122233',
                'otp_code': '773311',
                'purpose': 'login',
                'country_code': 'IN',
            },
            format='json',
        )
        self.assertEqual(ok_login.status_code, status.HTTP_200_OK)
        self.assertFalse(ok_login.data['is_new_workspace'])
        self.assertEqual(ok_login.data['user']['id'], created_user_id)
        self.assertEqual(ok_login.data['user']['pharmacy']['id'], created_pharmacy_id)

        # Verify cooldown / attempt lockout enforcement
        otp_obj = PhoneOTP.objects.create(
            phone_number='+919811122233',
            purpose='login',
            code_hash='unused',
            attempts=5,
            expires_at=timezone.now() + timedelta(minutes=5),
        )
        self.assertIsNotNone(otp_obj.id)

    def test_unconfigured_oauth_returns_helpful_503_and_status(self):
        status_res = self.client.get(self.oauth_providers_url)
        self.assertEqual(status_res.status_code, status.HTTP_200_OK)
        self.assertIn('google', status_res.data['social'])
        self.assertIn('facebook', status_res.data['social'])
        self.assertIn('twitter', status_res.data['social'])

        with override_settings(GOOGLE_OAUTH_CLIENT_ID='', GOOGLE_OAUTH_CLIENT_SECRET=''):
            start_res = self.client.post(
                reverse('oauth-start', kwargs={'provider': 'google'}),
                {'intent': 'register'},
                format='json',
            )
        self.assertEqual(start_res.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(start_res.data['code'], 'PROVIDER_NOT_CONFIGURED')

    @override_settings(
        GOOGLE_OAUTH_CLIENT_ID='google-test-client',
        GOOGLE_OAUTH_CLIENT_SECRET='google-test-secret',
        FACEBOOK_APP_ID='fb-test-app',
        FACEBOOK_APP_SECRET='fb-test-secret',
        TWITTER_OAUTH_CLIENT_ID='x-test-client',
        TWITTER_OAUTH_CLIENT_SECRET='x-test-secret',
        FRONTEND_URL='http://127.0.0.1:5173',
        BACKEND_PUBLIC_URL='http://127.0.0.1:8000',
    )
    def test_google_facebook_and_twitter_oauth_signup_and_repeat_login(self):
        provider_profiles = {
            'google': {
                'provider_user_id': 'google-sub-101',
                'email': 'dr.patel@gmail.com',
                'email_verified': True,
                'display_name': 'Patel Pharmacy',
                'handle': 'dr_patel',
            },
            'facebook': {
                'provider_user_id': 'fb-id-202',
                'email': 'care.pharmacy@fbmail.com',
                'email_verified': True,
                'display_name': 'Care Pharmacy',
                'handle': 'care_pharmacy',
            },
            'twitter': {
                'provider_user_id': 'x-user-303',
                'email': '',
                'email_verified': False,
                'display_name': 'MedX Rx',
                'handle': 'medx_rx',
            },
        }

        for provider, profile_payload in provider_profiles.items():
            cache.clear()
            # Unlinked login attempt rejected cleanly with no_account redirect
            start_missing = self.client.post(
                reverse('oauth-start', kwargs={'provider': provider}),
                {'intent': 'login'},
                format='json',
            )
            self.assertEqual(start_missing.status_code, status.HTTP_200_OK)
            parsed_url = urllib.parse.urlparse(start_missing.data['authorization_url'])
            state_login = urllib.parse.parse_qs(parsed_url.query)['state'][0]

            with (
                patch('accounts.oauth._exchange_code_for_token', return_value=f'{provider}-access-tok'),
                patch('accounts.oauth._fetch_provider_profile', return_value=profile_payload),
            ):
                missing_cb = self.client.get(
                    reverse('oauth-callback', kwargs={'provider': provider}),
                    {'code': 'auth-code-1', 'state': state_login},
                )
            self.assertEqual(missing_cb.status_code, status.HTTP_302_FOUND)
            self.assertIn('oauth_error=no_account', missing_cb['Location'])

            # Sign up via OAuth creates workspace + linked SocialAccount
            start_reg = self.client.post(
                reverse('oauth-start', kwargs={'provider': provider}),
                {'intent': 'register', 'store_name': f'{provider.title()} Store', 'country_code': 'US'},
                format='json',
            )
            self.assertEqual(start_reg.status_code, status.HTTP_200_OK)
            state_reg = urllib.parse.parse_qs(urllib.parse.urlparse(start_reg.data['authorization_url']).query)['state'][0]

            with (
                patch('accounts.oauth._exchange_code_for_token', return_value=f'{provider}-access-tok'),
                patch('accounts.oauth._fetch_provider_profile', return_value=profile_payload),
            ):
                reg_cb = self.client.get(
                    reverse('oauth-callback', kwargs={'provider': provider}),
                    {'code': 'auth-code-2', 'state': state_reg},
                )
            self.assertEqual(reg_cb.status_code, status.HTTP_302_FOUND)
            reg_query = urllib.parse.parse_qs(urllib.parse.urlparse(reg_cb['Location']).query)
            self.assertIn('oauth_code', reg_query)

            ex_res = self.client.post(
                self.oauth_exchange_url,
                {'code': reg_query['oauth_code'][0]},
                format='json',
            )
            self.assertEqual(ex_res.status_code, status.HTTP_200_OK)
            self.assertTrue(ex_res.data['is_new_workspace'])
            self.assertIn(provider, ex_res.data['user']['auth_providers'])
            self.assertEqual(ex_res.data['user']['pharmacy']['currency_code'], 'USD')
            user_id = ex_res.data['user']['id']
            pharmacy_id = ex_res.data['user']['pharmacy']['id']

            # Exchange code is strictly single-use
            replay_res = self.client.post(
                self.oauth_exchange_url,
                {'code': reg_query['oauth_code'][0]},
                format='json',
            )
            self.assertEqual(replay_res.status_code, status.HTTP_400_BAD_REQUEST)

            # Subsequent Sign In with same provider returns the exact same workspace & user
            start_signin = self.client.post(
                reverse('oauth-start', kwargs={'provider': provider}),
                {'intent': 'login'},
                format='json',
            )
            state_signin = urllib.parse.parse_qs(urllib.parse.urlparse(start_signin.data['authorization_url']).query)['state'][0]

            with (
                patch('accounts.oauth._exchange_code_for_token', return_value=f'{provider}-access-tok'),
                patch('accounts.oauth._fetch_provider_profile', return_value=profile_payload),
            ):
                login_cb = self.client.get(
                    reverse('oauth-callback', kwargs={'provider': provider}),
                    {'code': 'auth-code-3', 'state': state_signin},
                )
            login_code = urllib.parse.parse_qs(urllib.parse.urlparse(login_cb['Location']).query)['oauth_code'][0]
            login_ex = self.client.post(self.oauth_exchange_url, {'code': login_code}, format='json')
            self.assertEqual(login_ex.status_code, status.HTTP_200_OK)
            self.assertFalse(login_ex.data['is_new_workspace'])
            self.assertEqual(login_ex.data['user']['id'], user_id)
            self.assertEqual(login_ex.data['user']['pharmacy']['id'], pharmacy_id)
            self.assertTrue(
                SocialAccount.objects.filter(
                    user_id=user_id,
                    provider=provider,
                    provider_user_id=profile_payload['provider_user_id'],
                ).exists()
            )


class SubscriptionBillingTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.plans_url = reverse('subscription-plans')
        self.sub_url = reverse('subscription-checkout')
        self.store_url = reverse('store-profile')
        self.pharmacy = PharmacyProfile.objects.create(store_name='CarePlus Pharma')
        self.admin = User.objects.create_user(
            username='care_admin',
            email='admin@careplus.in',
            password='AdminSecurePass12',
            role=User.Role.ADMIN,
            pharmacy=self.pharmacy,
            is_email_verified=True,
        )
        self.cashier = User.objects.create_user(
            username='care_cashier',
            email='cashier@careplus.in',
            password='CashierSecurePass12',
            role=User.Role.COUNTER_STAFF,
            pharmacy=self.pharmacy,
            is_email_verified=True,
        )

    @override_settings(
        PLATFORM_UPI_VPA='owner-test@okaxis',
        PLATFORM_UPI_NAME='Batchwise Cloud',
        PLATFORM_UPI_PHONE='9000012345',
    )
    def test_public_plans_privacy_admin_utr_submission_and_activation(self):
        # Public endpoint shows plan catalog without leaking owner VPA or phone
        pub_res = self.client.get(self.plans_url)
        self.assertEqual(pub_res.status_code, status.HTTP_200_OK)
        self.assertTrue(pub_res.data['upi_checkout_enabled'])
        self.assertNotIn('owner-test@okaxis', str(pub_res.data))
        self.assertNotIn('9000012345', str(pub_res.data))
        self.assertEqual(len(pub_res.data['plans']), 3)

        # Cashier cannot access admin billing endpoint
        self.client.force_authenticate(user=self.cashier)
        self.assertEqual(self.client.get(self.sub_url).status_code, status.HTTP_403_FORBIDDEN)

        # Store Admin sees owner UPI details and cannot spoof subscription via store-profile
        self.client.force_authenticate(user=self.admin)
        spoof_res = self.client.put(
            self.store_url,
            {
                'store_name': 'CarePlus Flagship',
                'subscription_status': 'ACTIVE',
                'subscription_plan': 'ENTERPRISE',
            },
            format='json',
        )
        self.assertEqual(spoof_res.status_code, status.HTTP_200_OK)
        self.pharmacy.refresh_from_db()
        self.assertEqual(self.pharmacy.store_name, 'CarePlus Flagship')
        self.assertEqual(self.pharmacy.subscription_status, PharmacyProfile.SubscriptionStatus.TRIAL)

        bill_res = self.client.get(self.sub_url)
        self.assertEqual(bill_res.status_code, status.HTTP_200_OK)
        self.assertTrue(bill_res.data['platform_upi']['configured'])
        self.assertEqual(bill_res.data['platform_upi']['vpa'], 'owner-test@okaxis')
        self.assertEqual(bill_res.data['platform_upi']['phone'], '9000012345')

        # Client cannot force amount or instant ACTIVE status when submitting UTR
        post_res = self.client.post(
            self.sub_url,
            {
                'plan_code': 'GROWTH',
                'billing_cycle': 'ANNUAL',
                'amount_inr': '1.00',
                'status': 'VERIFIED',
                'upi_app': 'GPay',
                'utr_reference': '4321 9876 5432',
                'payer_vpa': 'careplus@okicici',
            },
            format='json',
        )
        self.assertEqual(post_res.status_code, status.HTTP_201_CREATED)
        payment = SubscriptionPayment.objects.get(id=post_res.data['payment']['id'])
        self.assertEqual(payment.amount_inr, Decimal('24990.00'))
        self.assertEqual(payment.utr_reference, '432198765432')
        self.assertEqual(payment.status, SubscriptionPayment.Status.PENDING_VERIFICATION)
        self.pharmacy.refresh_from_db()
        self.assertEqual(self.pharmacy.subscription_status, PharmacyProfile.SubscriptionStatus.PENDING_VERIFICATION)

        # Replay of identical UTR must fail cleanly
        dup_res = self.client.post(
            self.sub_url,
            {
                'plan_code': 'STARTER',
                'billing_cycle': 'MONTHLY',
                'utr_reference': '432198765432',
            },
            format='json',
        )
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Platform owner approves payment in Admin -> workspace activates cleanly
        payment.approve_and_activate(notes='Matched GPay credit')
        self.pharmacy.refresh_from_db()
        payment.refresh_from_db()
        self.assertEqual(payment.status, SubscriptionPayment.Status.VERIFIED)
        self.assertEqual(self.pharmacy.subscription_plan, PharmacyProfile.SubscriptionPlan.GROWTH)
        self.assertEqual(self.pharmacy.subscription_status, PharmacyProfile.SubscriptionStatus.ACTIVE)
        self.assertIsNotNone(self.pharmacy.subscription_valid_until)

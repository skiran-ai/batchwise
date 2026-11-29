import base64
import hashlib
import json
import logging
import secrets
import urllib.error
import urllib.parse
import urllib.request
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .auth_services import (
    AuthServiceError,
    create_pharmacy_workspace_user,
    generate_unique_username,
)
from .models import OAuthExchangeCode, OAuthState, PharmacyProfile, SocialAccount, User

logger = logging.getLogger(__name__)

OAUTH_STATE_TTL_MINUTES = 10
OAUTH_EXCHANGE_TTL_SECONDS = 120


class OAuthNotConfiguredError(AuthServiceError):
    def __init__(self, provider: str, client_env: str, secret_env: str, callback_uri: str):
        label = OAUTH_PROVIDER_SPECS[provider]['label']
        super().__init__(
            (
                f"{label} OAuth is not configured on the backend yet. "
                f"Add {client_env} and {secret_env} to backend .env and register callback URI: {callback_uri}"
            ),
            code='PROVIDER_NOT_CONFIGURED',
            status_code=503,
        )
        self.provider = provider
        self.client_env = client_env
        self.secret_env = secret_env
        self.callback_uri = callback_uri


OAUTH_PROVIDER_SPECS = {
    'google': {
        'label': 'Google',
        'client_id_setting': 'GOOGLE_OAUTH_CLIENT_ID',
        'client_secret_setting': 'GOOGLE_OAUTH_CLIENT_SECRET',
        'auth_url': 'https://accounts.google.com/o/oauth2/v2/auth',
        'token_url': 'https://oauth2.googleapis.com/token',
        'userinfo_url': 'https://openidconnect.googleapis.com/v1/userinfo',
        'scope': 'openid email profile',
        'pkce': True,
        'auth_method': 'body',
        'extra_auth_params': {'access_type': 'online', 'prompt': 'select_account'},
    },
    'facebook': {
        'label': 'Facebook',
        'client_id_setting': 'FACEBOOK_APP_ID',
        'client_secret_setting': 'FACEBOOK_APP_SECRET',
        'auth_url': 'https://www.facebook.com/v19.0/dialog/oauth',
        'token_url': 'https://graph.facebook.com/v19.0/oauth/access_token',
        'userinfo_url': 'https://graph.facebook.com/v19.0/me?fields=id,name,email',
        'scope': 'email,public_profile',
        'pkce': False,
        'auth_method': 'body',
        'extra_auth_params': {},
    },
    'twitter': {
        'label': 'X (Twitter)',
        'client_id_setting': 'TWITTER_OAUTH_CLIENT_ID',
        'client_secret_setting': 'TWITTER_OAUTH_CLIENT_SECRET',
        'auth_url': 'https://twitter.com/i/oauth2/authorize',
        'token_url': 'https://api.twitter.com/2/oauth2/token',
        'userinfo_url': 'https://api.twitter.com/2/users/me?user.fields=profile_image_url,name,username',
        'scope': 'users.read tweet.read',
        'pkce': True,
        'auth_method': 'basic',
        'extra_auth_params': {},
    },
}


def get_callback_uri(provider: str) -> str:
    return f"{settings.BACKEND_PUBLIC_URL}/api/accounts/oauth/{provider}/callback/"


def get_provider_credentials(provider: str) -> tuple[str, str]:
    spec = OAUTH_PROVIDER_SPECS.get(provider)
    if not spec:
        raise AuthServiceError(f"Unsupported auth provider: {provider}", code='UNSUPPORTED_PROVIDER', status_code=400)
    client_id = getattr(settings, spec['client_id_setting'], '').strip()
    client_secret = getattr(settings, spec['client_secret_setting'], '').strip()
    return client_id, client_secret


def get_providers_status() -> dict:
    providers = {}
    for key, spec in OAUTH_PROVIDER_SPECS.items():
        cid, csec = get_provider_credentials(key)
        configured = bool(cid and (csec or key == 'twitter'))
        providers[key] = {
            'label': spec['label'],
            'configured': configured,
            'callback_uri': get_callback_uri(key),
        }
    return providers


def _pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode('ascii')).digest()
    return base64.urlsafe_b64encode(digest).decode('ascii').rstrip('=')


def start_oauth_flow(
    *,
    provider: str,
    intent: str = 'login',
    store_name: str = '',
    country_code: str = 'IN',
) -> str:
    spec = OAUTH_PROVIDER_SPECS.get(provider)
    if not spec:
        raise AuthServiceError("Unsupported OAuth provider.", code='UNSUPPORTED_PROVIDER', status_code=400)

    client_id, client_secret = get_provider_credentials(provider)
    if not client_id or (provider != 'twitter' and not client_secret):
        raise OAuthNotConfiguredError(
            provider,
            spec['client_id_setting'],
            spec['client_secret_setting'],
            get_callback_uri(provider),
        )

    normalized_intent = 'register' if intent == 'register' else 'login'
    state = secrets.token_urlsafe(32)
    code_verifier = secrets.token_urlsafe(64) if spec['pkce'] else ''

    OAuthState.objects.create(
        state=state,
        provider=provider,
        intent=normalized_intent,
        store_name=(store_name or '')[:255],
        country_code=(country_code or 'IN')[:5],
        code_verifier=code_verifier,
        expires_at=timezone.now() + timedelta(minutes=OAUTH_STATE_TTL_MINUTES),
    )

    params = {
        'client_id': client_id,
        'redirect_uri': get_callback_uri(provider),
        'response_type': 'code',
        'scope': spec['scope'],
        'state': state,
        **spec['extra_auth_params'],
    }
    if spec['pkce']:
        params['code_challenge'] = _pkce_challenge(code_verifier)
        params['code_challenge_method'] = 'S256'

    return f"{spec['auth_url']}?{urllib.parse.urlencode(params)}"


def _exchange_code_for_token(provider: str, code: str, code_verifier: str) -> str:
    spec = OAUTH_PROVIDER_SPECS[provider]
    client_id, client_secret = get_provider_credentials(provider)
    redirect_uri = get_callback_uri(provider)

    form = {
        'code': code,
        'redirect_uri': redirect_uri,
        'grant_type': 'authorization_code',
    }
    headers = {
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'BatchwiseAuth/1.0',
    }

    if spec['pkce'] and code_verifier:
        form['code_verifier'] = code_verifier

    if spec['auth_method'] == 'basic' and client_secret:
        creds = base64.b64encode(f"{client_id}:{client_secret}".encode('utf-8')).decode('ascii')
        headers['Authorization'] = f"Basic {creds}"
        form['client_id'] = client_id
    else:
        form['client_id'] = client_id
        if client_secret:
            form['client_secret'] = client_secret

    req = urllib.request.Request(
        spec['token_url'],
        data=urllib.parse.urlencode(form).encode('utf-8'),
        headers=headers,
        method='POST',
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode('utf-8'))
    except urllib.error.HTTPError as exc:
        logger.warning("OAuth token exchange HTTP error for %s: %s", provider, exc.code)
        raise AuthServiceError(
            f"Could not complete sign-in with {spec['label']}.",
            code='OAUTH_TOKEN_ERROR',
            status_code=400,
        ) from exc
    except urllib.error.URLError as exc:
        logger.exception("OAuth token network error for %s", provider)
        raise AuthServiceError(
            f"Unable to reach {spec['label']} servers.",
            code='OAUTH_NETWORK_ERROR',
            status_code=502,
        ) from exc

    access_token = data.get('access_token')
    if not access_token:
        raise AuthServiceError(
            f"{spec['label']} did not return a valid access token.",
            code='OAUTH_TOKEN_ERROR',
            status_code=400,
        )
    return access_token


def _fetch_provider_profile(provider: str, access_token: str) -> dict:
    spec = OAUTH_PROVIDER_SPECS[provider]
    req = urllib.request.Request(
        spec['userinfo_url'],
        headers={
            'Authorization': f"Bearer {access_token}",
            'Accept': 'application/json',
            'User-Agent': 'BatchwiseAuth/1.0',
        },
        method='GET',
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode('utf-8'))
    except (urllib.error.HTTPError, urllib.error.URLError) as exc:
        logger.warning("OAuth userinfo fetch failed for %s: %s", provider, exc)
        raise AuthServiceError(
            f"Could not read verified profile details from {spec['label']}.",
            code='OAUTH_USERINFO_ERROR',
            status_code=400,
        ) from exc

    if provider == 'google':
        pid = str(payload.get('sub') or '').strip()
        email = (payload.get('email') or '').strip().lower()
        return {
            'provider_user_id': pid,
            'email': email,
            'email_verified': bool(payload.get('email_verified') and email),
            'display_name': (payload.get('name') or '').strip(),
            'handle': email.split('@')[0] if '@' in email else '',
        }

    if provider == 'facebook':
        pid = str(payload.get('id') or '').strip()
        email = (payload.get('email') or '').strip().lower()
        return {
            'provider_user_id': pid,
            'email': email,
            'email_verified': bool(email),
            'display_name': (payload.get('name') or '').strip(),
            'handle': (payload.get('name') or '').strip(),
        }

    # twitter (X) v2 /users/me -> { data: { id, name, username } }
    data = payload.get('data') or {}
    pid = str(data.get('id') or '').strip()
    handle = (data.get('username') or '').strip()
    return {
        'provider_user_id': pid,
        'email': '',
        'email_verified': False,
        'display_name': (data.get('name') or handle or '').strip(),
        'handle': handle,
    }


@transaction.atomic
def complete_oauth_callback(*, provider: str, code: str, state_token: str) -> OAuthExchangeCode:
    if provider not in OAUTH_PROVIDER_SPECS:
        raise AuthServiceError("Unsupported OAuth provider.", code='UNSUPPORTED_PROVIDER', status_code=400)

    state_obj = OAuthState.objects.select_for_update().filter(state=state_token, provider=provider).first()
    if not state_obj:
        raise AuthServiceError("Invalid or expired OAuth state. Please try again.", code='INVALID_OAUTH_STATE', status_code=400)

    is_expired = timezone.now() > state_obj.expires_at
    intent = state_obj.intent
    store_name = state_obj.store_name
    country_code = state_obj.country_code
    code_verifier = state_obj.code_verifier
    state_obj.delete()

    if is_expired:
        raise AuthServiceError("OAuth sign-in session expired. Please try again.", code='OAUTH_STATE_EXPIRED', status_code=400)

    access_token = _exchange_code_for_token(provider, code, code_verifier)
    profile = _fetch_provider_profile(provider, access_token)
    pid = profile['provider_user_id']
    if not pid:
        raise AuthServiceError("Provider profile missing unique user ID.", code='OAUTH_PROFILE_INVALID', status_code=400)

    social = (
        SocialAccount.objects.select_related('user', 'user__pharmacy')
        .filter(provider=provider, provider_user_id=pid)
        .first()
    )

    is_new_workspace = False
    if social:
        user = social.user
        if not user.is_active:
            raise AuthServiceError("This account is inactive.", code='ACCOUNT_INACTIVE', status_code=403)
        social.email = profile['email']
        social.handle = profile['handle']
        social.display_name = profile['display_name']
        social.save(update_fields=['email', 'handle', 'display_name', 'updated_at'])
        if not user.pharmacy:
            user.pharmacy = PharmacyProfile.get_active_profile()
            user.save(update_fields=['pharmacy'])
    elif profile['email'] and profile['email_verified'] and User.objects.filter(email__iexact=profile['email']).count() == 1:
        user = User.objects.filter(email__iexact=profile['email']).first()
        if not user.is_active:
            raise AuthServiceError("This account is inactive.", code='ACCOUNT_INACTIVE', status_code=403)
        SocialAccount.objects.create(
            user=user,
            provider=provider,
            provider_user_id=pid,
            email=profile['email'],
            handle=profile['handle'],
            display_name=profile['display_name'],
        )
        updates = []
        if not user.is_email_verified:
            user.is_email_verified = True
            updates.append('is_email_verified')
        if not user.pharmacy:
            user.pharmacy = PharmacyProfile.get_active_profile()
            updates.append('pharmacy')
        if updates:
            user.save(update_fields=updates)
    else:
        if intent != 'register':
            label = OAUTH_PROVIDER_SPECS[provider]['label']
            raise AuthServiceError(
                f"No Batchwise workspace is linked to this {label} account yet. Switch to Create Workspace to sign up with {label}.",
                code='OAUTH_NO_ACCOUNT',
                status_code=404,
            )

        username_hint = profile['handle'] or profile['display_name'] or f"{provider}_{pid[:8]}"
        username = generate_unique_username(username_hint)
        resolved_store = (store_name or '').strip() or (
            f"{profile['display_name']}'s Pharmacy" if profile['display_name'] else f"{username}'s Pharmacy"
        )
        user = create_pharmacy_workspace_user(
            username=username,
            email=profile['email'],
            store_name=resolved_store,
            country_code=country_code,
            is_email_verified=profile['email_verified'],
        )
        SocialAccount.objects.create(
            user=user,
            provider=provider,
            provider_user_id=pid,
            email=profile['email'],
            handle=profile['handle'],
            display_name=profile['display_name'],
        )
        is_new_workspace = True

    exchange_code = secrets.token_urlsafe(32)
    return OAuthExchangeCode.objects.create(
        code=exchange_code,
        user=user,
        provider=provider,
        is_new_workspace=is_new_workspace,
        expires_at=timezone.now() + timedelta(seconds=OAUTH_EXCHANGE_TTL_SECONDS),
    )


@transaction.atomic
def redeem_oauth_exchange_code(code: str) -> tuple[User, str, bool]:
    record = (
        OAuthExchangeCode.objects.select_for_update(of=('self',))
        .select_related('user', 'user__pharmacy')
        .filter(code=(code or '').strip())
        .first()
    )
    if not record:
        raise AuthServiceError("Invalid or expired OAuth exchange code.", code='INVALID_EXCHANGE_CODE', status_code=400)

    user = record.user
    provider = record.provider
    is_new = record.is_new_workspace
    expired = timezone.now() > record.expires_at
    record.delete()

    if expired:
        raise AuthServiceError("OAuth sign-in code expired. Please sign in again.", code='EXCHANGE_EXPIRED', status_code=400)
    if not user.is_active:
        raise AuthServiceError("This account is inactive.", code='ACCOUNT_INACTIVE', status_code=403)
    return user, provider, is_new

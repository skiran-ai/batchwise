"""
Django settings for config project.
Configured for both local development and containerized production via .env.
"""

import importlib.util
import os
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / '.env')


def _env_list(name: str, default: str) -> list[str]:
    raw = os.environ.get(name, default)
    return [item.strip() for item in raw.split(',') if item.strip()]


DEBUG = os.environ.get('DJANGO_DEBUG', 'True').lower() == 'true'

_raw_secret_key = os.environ.get('DJANGO_SECRET_KEY', '').strip()
if not _raw_secret_key:
    if DEBUG:
        _raw_secret_key = 'django-dev-only-local-ephemeral-key'
    else:
        raise ImproperlyConfigured('DJANGO_SECRET_KEY environment variable is required when DJANGO_DEBUG=False.')
elif not DEBUG and _raw_secret_key.startswith(('django-insecure', 'replace-with')):
    raise ImproperlyConfigured('DJANGO_SECRET_KEY must be replaced with a secure random key in production.')
SECRET_KEY = _raw_secret_key

ALLOWED_HOSTS = _env_list('DJANGO_ALLOWED_HOSTS', '127.0.0.1,localhost')
_render_hostname = os.environ.get('RENDER_EXTERNAL_HOSTNAME', '').strip()
if _render_hostname:
    for _host in (_render_hostname, '.onrender.com', '127.0.0.1', 'localhost'):
        if _host not in ALLOWED_HOSTS:
            ALLOWED_HOSTS.append(_host)
CSRF_TRUSTED_ORIGINS = _env_list(
    'DJANGO_CSRF_TRUSTED_ORIGINS',
    'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1,http://localhost'
)

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'rest_framework.authtoken',
    'corsheaders',
    'accounts',
    'inventory',
    'purchases',
    'sales',
    'ai_agent',
]

ROOT_URLCONF = 'config.urls'

HAS_WHITENOISE = importlib.util.find_spec('whitenoise') is not None

MIDDLEWARE = [
    'config.middleware.HealthCheckMiddleware',
    'django.middleware.security.SecurityMiddleware',
    *( ['whitenoise.middleware.WhiteNoiseMiddleware'] if HAS_WHITENOISE else [] ),
    'django.contrib.sessions.middleware.SessionMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

CORS_ALLOWED_ORIGINS = _env_list(
    'DJANGO_CORS_ALLOWED_ORIGINS',
    'http://127.0.0.1:5173,http://localhost:5173'
)
CORS_ALLOWED_ORIGIN_REGEXES = _env_list('DJANGO_CORS_ORIGIN_REGEXES', '')
CORS_ALLOW_ALL_ORIGINS = os.environ.get('DJANGO_CORS_ALLOW_ALL', 'False').lower() == 'true'
CORS_ALLOW_CREDENTIALS = True

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

_database_url = os.environ.get('DATABASE_URL', '').strip()
if _database_url:
    _parsed_db = urlparse(_database_url)
    _db_query = parse_qs(_parsed_db.query)
    _db_options = {}
    if 'sslmode' in _db_query and _db_query['sslmode']:
        _db_options['sslmode'] = _db_query['sslmode'][0]
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': _parsed_db.path.lstrip('/'),
            'USER': _parsed_db.username or 'postgres',
            'PASSWORD': _parsed_db.password or '',
            'HOST': _parsed_db.hostname or 'localhost',
            'PORT': str(_parsed_db.port or 5432),
            'CONN_MAX_AGE': 60,
            **({'OPTIONS': _db_options} if _db_options else {}),
        }
    }
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': os.environ.get('DB_NAME', 'batchwise_db'),
            'USER': os.environ.get('DB_USER', 'postgres'),
            'PASSWORD': os.environ.get('DB_PASSWORD', 'root' if DEBUG else ''),
            'HOST': os.environ.get('DB_HOST', 'localhost'),
            'PORT': os.environ.get('DB_PORT', '5432'),
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator', 'OPTIONS': {'min_length': 12}},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

LANGUAGE_CODE = 'en-us'
TIME_ZONE = os.environ.get('DJANGO_TIME_ZONE', 'UTC')
USE_I18N = True
USE_TZ = True

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

SECURE_SSL = os.environ.get('DJANGO_SECURE_SSL', str(not DEBUG)).lower() == 'true'
if SECURE_SSL:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
if not DEBUG:
    SECURE_BROWSER_XSS_FILTER = True
    SECURE_CONTENT_TYPE_NOSNIFF = True

AUTH_USER_MODEL = 'accounts.User'

FRONTEND_URL = os.environ.get('FRONTEND_URL', 'http://127.0.0.1:5173').rstrip('/')
_raw_backend_public_url = os.environ.get('BACKEND_PUBLIC_URL', '').strip()
if _raw_backend_public_url:
    BACKEND_PUBLIC_URL = _raw_backend_public_url.rstrip('/')
elif _render_hostname:
    BACKEND_PUBLIC_URL = f"https://{_render_hostname}".rstrip('/')
else:
    BACKEND_PUBLIC_URL = 'http://127.0.0.1:8000'
if FRONTEND_URL.startswith(('http://', 'https://')):
    if FRONTEND_URL not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(FRONTEND_URL)
    if FRONTEND_URL not in CORS_ALLOWED_ORIGINS:
        CORS_ALLOWED_ORIGINS.append(FRONTEND_URL)

# Social OAuth 2.0 Providers (Google, Facebook, X / Twitter)
GOOGLE_OAUTH_CLIENT_ID = os.environ.get('GOOGLE_OAUTH_CLIENT_ID', '').strip()
GOOGLE_OAUTH_CLIENT_SECRET = os.environ.get('GOOGLE_OAUTH_CLIENT_SECRET', '').strip()
FACEBOOK_APP_ID = os.environ.get('FACEBOOK_APP_ID', '').strip()
FACEBOOK_APP_SECRET = os.environ.get('FACEBOOK_APP_SECRET', '').strip()
TWITTER_OAUTH_CLIENT_ID = os.environ.get('TWITTER_OAUTH_CLIENT_ID', '').strip()
TWITTER_OAUTH_CLIENT_SECRET = os.environ.get('TWITTER_OAUTH_CLIENT_SECRET', '').strip()

# SMS / Phone OTP Provider (Twilio REST API in production; console log in DEBUG dev)
TWILIO_ACCOUNT_SID = os.environ.get('TWILIO_ACCOUNT_SID', '').strip()
TWILIO_AUTH_TOKEN = os.environ.get('TWILIO_AUTH_TOKEN', '').strip()
TWILIO_FROM_NUMBER = os.environ.get('TWILIO_FROM_NUMBER', '').strip()

# Platform SaaS Subscription Settlement (Batchwise Owner UPI Receiver)
PLATFORM_UPI_VPA = os.environ.get('PLATFORM_UPI_VPA', '').strip()
PLATFORM_UPI_NAME = os.environ.get('PLATFORM_UPI_NAME', 'Batchwise Cloud').strip()
PLATFORM_UPI_PHONE = os.environ.get('PLATFORM_UPI_PHONE', '').strip()

# Email Configuration (Console in dev; SMTP via env in production)
EMAIL_BACKEND = os.environ.get('DJANGO_EMAIL_BACKEND', 'django.core.mail.backends.console.EmailBackend')
EMAIL_HOST = os.environ.get('EMAIL_HOST', '').strip()
EMAIL_PORT = int(os.environ.get('EMAIL_PORT', '587'))
EMAIL_USE_TLS = os.environ.get('EMAIL_USE_TLS', 'True').lower() == 'true'
EMAIL_HOST_USER = os.environ.get('EMAIL_HOST_USER', '').strip()
EMAIL_HOST_PASSWORD = os.environ.get('EMAIL_HOST_PASSWORD', '')
DEFAULT_FROM_EMAIL = os.environ.get('DEFAULT_FROM_EMAIL', 'noreply@batchwise.app')
EMAIL_DELIVERY_CONFIGURED = (
    EMAIL_BACKEND != 'django.core.mail.backends.console.EmailBackend'
    and (not EMAIL_BACKEND.endswith('smtp.EmailBackend') or bool(EMAIL_HOST))
)
_raw_require_email_verify = os.environ.get('DJANGO_REQUIRE_EMAIL_VERIFICATION', '').strip().lower()
if _raw_require_email_verify in ('true', 'false'):
    REQUIRE_EMAIL_VERIFICATION = _raw_require_email_verify == 'true' and EMAIL_DELIVERY_CONFIGURED
else:
    REQUIRE_EMAIL_VERIFICATION = (not DEBUG) and EMAIL_DELIVERY_CONFIGURED

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework.authentication.TokenAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'anon': os.environ.get('THROTTLE_ANON_RATE', '30/min'),
        'user': os.environ.get('THROTTLE_USER_RATE', '120/min'),
        'auth': os.environ.get('THROTTLE_AUTH_RATE', '15/min'),
        'ai_extract': os.environ.get('THROTTLE_AI_RATE', '25/hour'),
    },
}

# Optional Sentry Error Tracking (#24)
SENTRY_DSN = os.environ.get('SENTRY_DSN', '').strip()
if SENTRY_DSN and importlib.util.find_spec('sentry_sdk') is not None:
    import sentry_sdk
    from sentry_sdk.integrations.django import DjangoIntegration

    sentry_sdk.init(
        dsn=SENTRY_DSN,
        integrations=[DjangoIntegration()],
        traces_sample_rate=float(os.environ.get('SENTRY_TRACES_SAMPLE_RATE', '0.1')),
        send_default_pii=False,
        environment=os.environ.get('SENTRY_ENVIRONMENT', 'development' if DEBUG else 'production'),
    )

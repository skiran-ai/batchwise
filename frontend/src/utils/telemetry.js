import * as Sentry from '@sentry/react';

// Consent-gated analytics (#23, #27) and privacy-safe Sentry error reporting (#24, #29)

const CONSENT_KEY = 'batchwise_cookie_consent';
let sentryInitialized = false;

export function initSentry() {
  if (sentryInitialized) return;
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
  });
  sentryInitialized = true;
}

export function getCookieConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY); // 'accepted' | 'essential' | null
  } catch {
    return null;
  }
}

export function setCookieConsent(value) {
  try {
    localStorage.setItem(CONSENT_KEY, value);
    window.dispatchEvent(new CustomEvent('batchwise:consent', { detail: value }));
  } catch {
    // Ignore storage quota issues
  }
}

export function clearCookieConsent() {
  try {
    localStorage.removeItem(CONSENT_KEY);
    window.dispatchEvent(new CustomEvent('batchwise:consent', { detail: null }));
  } catch {
    // Ignore storage issues
  }
}

export function trackEvent(eventName, properties = {}) {
  if (getCookieConsent() !== 'accepted') return;
  const key = import.meta.env.VITE_POSTHOG_KEY;
  const host = (import.meta.env.VITE_POSTHOG_HOST || 'https://app.posthog.com').replace(/\/+$/, '');
  if (!key) return;

  try {
    fetch(`${host}/capture/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        api_key: key,
        event: eventName,
        properties: {
          ...properties,
          distinct_id: properties.distinct_id || 'anonymous_visitor',
          pathname: window.location.pathname,
        },
        timestamp: new Date().toISOString(),
      }),
    }).catch(() => {});
  } catch {
    // Never break app UX on telemetry failure
  }
}

export function captureException(error, context = {}) {
  if (import.meta.env.DEV) {
    // Only emit debug stack traces in local development
    // eslint-disable-next-line no-console
    console.warn('[Batchwise Dev Error]', context, error);
  }

  if (!sentryInitialized) return;
  Sentry.captureException(error instanceof Error ? error : new Error(String(error || 'Unknown error')), {
    tags: { route: window.location.pathname, ...context },
  });
}

import React, { useState, useEffect } from 'react';
import { getCookieConsent, setCookieConsent, trackEvent } from '../utils/telemetry';
import Button from './ui/Button';
import Card from './ui/Card';
import { Cookie } from 'lucide-react';

export default function CookieBanner({ onOpenPrivacy }) {
  const [consent, setConsent] = useState(() => getCookieConsent());

  useEffect(() => {
    const handler = (e) => setConsent(e.detail);
    window.addEventListener('batchwise:consent', handler);
    return () => window.removeEventListener('batchwise:consent', handler);
  }, []);

  if (consent === 'accepted' || consent === 'essential') {
    return null;
  }

  const handleAccept = () => {
    setCookieConsent('accepted');
    setConsent('accepted');
    trackEvent('consent_accepted');
  };

  const handleEssentialOnly = () => {
    setCookieConsent('essential');
    setConsent('essential');
  };

  return (
    <aside
      aria-label="Cookie consent"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-lg z-50"
    >
      <Card className="bg-surface/95 backdrop-blur-xl shadow-2xl p-4 space-y-2.5 text-xs">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-surface-tint border border-emerald-200 text-brand flex items-center justify-center shrink-0">
            <Cookie className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="font-bold text-ink">Cookie &amp; Privacy Preferences</h3>
            <p className="text-ink-muted leading-relaxed">
              Batchwise uses essential authentication storage to keep you signed in. Optional analytics stay disabled unless you choose Accept.{' '}
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="text-brand font-bold underline cursor-pointer"
              >
                Privacy Policy
              </button>
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" size="md" onClick={handleEssentialOnly}>
            Essential Only
          </Button>
          <Button variant="primary" size="md" onClick={handleAccept}>
            Accept Analytics
          </Button>
        </div>
      </Card>
    </aside>
  );
}

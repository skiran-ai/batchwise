import React, { useEffect, useState } from 'react';
import api from '../api';
import Modal from './ui/Modal';
import Button, { INPUT_FIELD_CLASS } from './ui/Button';
import Badge from './ui/Badge';
import LocalQrCode from './ui/LocalQrCode';
import { Skeleton } from './ui/Skeleton';
import { extractApiError } from '../utils/apiError';
import {
  DEFAULT_SAAS_PLANS,
  formatInrPrice,
  formatSubscriptionStatusLabel,
  getSubscriptionBadgeVariant,
} from '../utils/subscriptionPlans';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  Phone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

function SubscriptionModalContent({ storeProfile, onClose, onSubscriptionUpdated }) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [plans, setPlans] = useState(DEFAULT_SAAS_PLANS);
  const [subscription, setSubscription] = useState({
    plan: storeProfile?.subscription_plan || 'TRIAL',
    plan_label: storeProfile?.subscription_plan || '14-Day Clinical Trial',
    status: storeProfile?.subscription_status || 'TRIAL',
    status_label: 'Trial Active',
    valid_until: storeProfile?.subscription_valid_until || null,
  });
  const [platformUpi, setPlatformUpi] = useState({
    configured: false,
    vpa: '',
    payee_name: 'Batchwise Cloud',
    phone: '',
  });
  const [payments, setPayments] = useState([]);
  const [selectedPlan, setSelectedPlan] = useState('GROWTH');
  const [billingCycle, setBillingCycle] = useState('MONTHLY');
  const [upiApp, setUpiApp] = useState('Google Pay');
  const [payerVpa, setPayerVpa] = useState('');
  const [utrReference, setUtrReference] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/accounts/subscription/')
      .then((res) => {
        if (!active) return;
        if (res.data.plans?.length) setPlans(res.data.plans);
        if (res.data.subscription) setSubscription(res.data.subscription);
        if (res.data.platform_upi) setPlatformUpi(res.data.platform_upi);
        if (Array.isArray(res.data.payments)) setPayments(res.data.payments);
      })
      .catch((err) => {
        if (active) setError(extractApiError(err, 'Unable to load subscription billing details.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activePlanObj = plans.find((p) => p.code === selectedPlan) || plans[0];
  const amountNum = Number(
    billingCycle === 'ANNUAL' ? activePlanObj.annual_inr : activePlanObj.monthly_inr
  );

  const upiIntentUrl =
    platformUpi.configured && platformUpi.vpa
      ? `upi://pay?pa=${encodeURIComponent(platformUpi.vpa)}&pn=${encodeURIComponent(
          platformUpi.payee_name || 'Batchwise Cloud'
        )}&am=${amountNum.toFixed(2)}&cu=INR&tn=${encodeURIComponent(
          `Batchwise ${activePlanObj.code} ${billingCycle} - ${storeProfile?.store_name || 'Pharmacy'}`
        )}`
      : '';

  const handleCopy = async (label, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(''), 1800);
    } catch {
      setCopiedField('');
    }
  };

  const handleSubmitUtr = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const res = await api.post('/accounts/subscription/', {
        plan_code: activePlanObj.code,
        billing_cycle: billingCycle,
        upi_app: upiApp,
        payer_vpa: payerVpa.trim(),
        utr_reference: utrReference.trim(),
      });
      setNotice(
        res.data.message ||
          'UPI UTR reference submitted! Plan activates once verification is confirmed.'
      );
      setUtrReference('');
      if (res.data.payment) {
        setPayments((prev) => [res.data.payment, ...prev]);
      }
      if (res.data.subscription) {
        setSubscription(res.data.subscription);
        if (onSubscriptionUpdated) {
          onSubscriptionUpdated({
            ...(storeProfile || {}),
            subscription_plan: res.data.subscription.plan,
            subscription_status: res.data.subscription.status,
            subscription_valid_until: res.data.subscription.valid_until,
          });
        }
      }
    } catch (err) {
      setError(extractApiError(err, 'Could not submit UPI UTR reference.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-16 rounded-2xl" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
        <Skeleton className="h-44 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="p-6 overflow-y-auto space-y-5 text-xs">
      {/* Current Plan Status Strip */}
      <div className="p-4 rounded-2xl bg-surface-subtle border border-border flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-ink text-sm">
              Current Workspace Plan: {subscription.plan_label}
            </span>
            <Badge variant={getSubscriptionBadgeVariant(subscription.status)}>
              {formatSubscriptionStatusLabel(subscription.status)}
            </Badge>
          </div>
          <p className="text-[11px] text-ink-muted">
            {subscription.valid_until
              ? `Valid through ${subscription.valid_until} • `
              : ''}
            Patient counter bills continue settling to your own store bank UPI; Batchwise SaaS plans settle directly to the Batchwise Cloud owner UPI below.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-surface border border-border shrink-0">
          <button
            type="button"
            onClick={() => setBillingCycle('MONTHLY')}
            aria-pressed={billingCycle === 'MONTHLY'}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
              billingCycle === 'MONTHLY'
                ? 'bg-action text-white'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle('ANNUAL')}
            aria-pressed={billingCycle === 'ANNUAL'}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
              billingCycle === 'ANNUAL'
                ? 'bg-brand text-white'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Annual (Save 17%)
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 font-semibold"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="p-3 bg-surface-tint border border-emerald-200 text-emerald-900 rounded-xl flex items-center gap-2 font-semibold"
        >
          <CheckCircle2 className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Plan Selection */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {plans.map((plan) => {
          const isSelected = plan.code === activePlanObj.code;
          const displayPrice =
            billingCycle === 'ANNUAL' ? plan.annual_inr : plan.monthly_inr;
          return (
            <button
              key={plan.code}
              type="button"
              onClick={() => setSelectedPlan(plan.code)}
              aria-pressed={isSelected}
              className={`text-left p-4 rounded-2xl border transition-colors flex flex-col justify-between gap-3 cursor-pointer ${
                isSelected
                  ? 'bg-surface-tint border-brand ring-2 ring-brand/20 shadow-sm'
                  : 'bg-surface border-border hover:border-emerald-300'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-ink text-sm">{plan.name}</span>
                  <Badge variant={plan.recommended ? 'brand' : 'slate'}>
                    {plan.badge}
                  </Badge>
                </div>
                <p className="text-[11px] text-ink-muted leading-snug">{plan.tagline}</p>
              </div>
              <div>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl font-mono font-black text-ink">
                    {formatInrPrice(displayPrice)}
                  </span>
                  <span className="text-[11px] text-ink-muted font-medium">
                    /{billingCycle === 'ANNUAL' ? 'year' : 'month'}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Platform Owner Direct UPI Settlement + UTR Submission */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 p-4 rounded-2xl bg-surface-tint/70 border border-emerald-200 flex flex-col items-center text-center justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-950">
              <ShieldCheck className="w-4 h-4 text-brand" aria-hidden="true" />
              Direct Batchwise UPI Pay
            </span>
            <p className="text-[11px] text-ink-muted">
              Scan with GPay, PhonePe, Paytm, or BHIM to pay{' '}
              <strong className="text-ink font-mono">{formatInrPrice(amountNum)}</strong>
            </p>
          </div>

          {upiIntentUrl ? (
            <div className="p-3 bg-surface rounded-2xl border border-emerald-200 shadow-xs">
              <LocalQrCode
                value={upiIntentUrl}
                size={152}
                alt="Batchwise Subscription Owner UPI QR"
                className="w-36 h-36 rounded-lg"
              />
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
              Direct UPI upgrade is temporarily unavailable. Continue enjoying your 14-day full clinical trial or contact Batchwise support.
            </div>
          )}

          {platformUpi.configured && (
            <div className="w-full space-y-2 text-left">
              <div className="p-2.5 rounded-xl bg-surface border border-emerald-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase font-bold text-ink-subtle block">
                    Official UPI ID
                  </span>
                  <span className="font-mono font-bold text-ink block truncate">
                    {platformUpi.vpa}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('vpa', platformUpi.vpa)}
                  className="px-2.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-muted border border-border text-ink font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedField === 'vpa' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              {platformUpi.phone && (
                <div className="p-2.5 rounded-xl bg-surface border border-emerald-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase font-bold text-ink-subtle block">
                      GPay / PhonePe Number
                    </span>
                    <span className="font-mono font-bold text-ink inline-flex items-center gap-1">
                      <Phone className="w-3 h-3 text-brand" aria-hidden="true" />
                      {platformUpi.phone}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('phone', platformUpi.phone)}
                    className="px-2.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-muted border border-border text-ink font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedField === 'phone' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {upiIntentUrl && (
                <a
                  href={upiIntentUrl}
                  className="sm:hidden w-full min-h-[40px] rounded-xl bg-brand text-white font-bold flex items-center justify-center gap-1.5 py-2 shadow-xs"
                >
                  <span>Open Installed UPI App</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmitUtr}
          className="lg:col-span-7 p-4 rounded-2xl bg-surface border border-border flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-black text-ink flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-brand" aria-hidden="true" />
                Submit Payment UTR for Verification
              </h3>
              <p className="text-[11px] text-ink-muted mt-0.5">
                After paying {formatInrPrice(amountNum)} via UPI, paste the 12-digit UTR / Transaction ID from your UPI app. Your workspace stays{' '}
                <strong className="text-ink">Pending Verification</strong> until confirmed against our bank statement.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sub-upi-app" className="font-bold text-ink-muted block mb-1">
                  UPI App Used
                </label>
                <select
                  id="sub-upi-app"
                  value={upiApp}
                  onChange={(e) => setUpiApp(e.target.value)}
                  className={`${INPUT_FIELD_CLASS} bg-surface font-semibold`}
                >
                  <option value="Google Pay">Google Pay (GPay)</option>
                  <option value="PhonePe">PhonePe</option>
                  <option value="Paytm">Paytm</option>
                  <option value="BHIM UPI">BHIM / Bank UPI</option>
                  <option value="Any UPI App">Other UPI App</option>
                </select>
              </div>
              <div>
                <label htmlFor="sub-payer-vpa" className="font-bold text-ink-muted block mb-1">
                  Your Payer UPI ID (Optional)
                </label>
                <input
                  id="sub-payer-vpa"
                  type="text"
                  value={payerVpa}
                  onChange={(e) => setPayerVpa(e.target.value)}
                  placeholder="yourstore@okicici"
                  className={`${INPUT_FIELD_CLASS} font-mono`}
                />
              </div>
            </div>

            <div>
              <label htmlFor="sub-utr-ref" className="font-bold text-ink block mb-1">
                12-Digit UPI UTR / Bank Reference *
              </label>
              <input
                id="sub-utr-ref"
                type="text"
                required
                minLength={8}
                value={utrReference}
                onChange={(e) => setUtrReference(e.target.value.toUpperCase())}
                placeholder="e.g. 432198765432"
                className={`${INPUT_FIELD_CLASS} font-mono text-sm tracking-wider`}
              />
            </div>

            <div className="p-3 rounded-xl bg-surface-subtle border border-border space-y-1">
              <span className="font-bold text-ink block">
                Included in {activePlanObj.name}:
              </span>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-ink-muted">
                {activePlanObj.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-brand shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border">
            <Button variant="secondary" size="md" onClick={onClose}>
              Close
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={submitting || !platformUpi.configured}
            >
              {submitting
                ? 'Submitting UTR...'
                : `Submit UTR (${formatInrPrice(amountNum)})`}
            </Button>
          </div>
        </form>
      </div>

      {/* Payment Ledger */}
      {payments.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-border">
          <h4 className="font-bold text-ink">Subscription Payment Submissions</h4>
          <div className="border border-border rounded-2xl overflow-hidden bg-surface">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-subtle text-ink-muted text-[10px] uppercase">
                <tr>
                  <th className="p-3">UTR Reference</th>
                  <th className="p-3">Plan</th>
                  <th className="p-3">Amount</th>
                  <th className="p-3">App / Date</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3 font-mono font-bold text-ink">{p.utr_reference}</td>
                    <td className="p-3 font-semibold text-ink">
                      {p.plan_code} ({p.billing_cycle})
                    </td>
                    <td className="p-3 font-mono font-bold text-ink">
                      {formatInrPrice(p.amount_inr)}
                    </td>
                    <td className="p-3 text-ink-muted">
                      {p.upi_app} • {new Date(p.created_at).toLocaleDateString()}
                    </td>
                    <td className="p-3">
                      <Badge variant={getSubscriptionBadgeVariant(p.status)}>
                        {formatSubscriptionStatusLabel(p.status)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SubscriptionModal({
  isOpen,
  onClose,
  storeProfile,
  onSubscriptionUpdated,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="subscription-modal-title"
      maxWidthClass="max-w-4xl"
      header={
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-brand/10 flex items-center justify-center text-brand">
            <Crown className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="subscription-modal-title" className="text-base font-black text-ink">
              Batchwise SaaS Plan &amp; UPI Settlement
            </h2>
            <p className="text-[11px] text-ink-muted">
              Upgrade your pharmacy workspace directly via UPI QR or phone number
            </p>
          </div>
        </div>
      }
    >
      {isOpen && (
        <SubscriptionModalContent
          storeProfile={storeProfile}
          onClose={onClose}
          onSubscriptionUpdated={onSubscriptionUpdated}
        />
      )}
    </Modal>
  );
}

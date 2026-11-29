import React, { useState, useEffect } from 'react';
import Modal from './ui/Modal';
import Button, { INPUT_FIELD_CLASS } from './ui/Button';
import { formatMoney } from '../utils/currency';
import {
  QrCode,
  CreditCard,
  Banknote,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Smartphone,
  RefreshCw,
} from 'lucide-react';

function PaymentGatewayContent({
  totalAmount,
  onPaymentSuccess,
  customerName,
  initialMethod,
  storeProfile,
}) {
  const currencyCode = storeProfile?.currency_code || 'INR';
  const isUpiRegion = currencyCode === 'INR' || Boolean(storeProfile?.merchant_upi_vpa);
  const resolvedInitial =
    initialMethod === 'UPI' && !isUpiRegion ? 'CARD' : initialMethod || 'CARD';

  const [method, setMethod] = useState(resolvedInitial);
  const [timer, setTimer] = useState(300);
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [txnId, setTxnId] = useState('');
  const [utrRef, setUtrRef] = useState('');
  const [cashTendered, setCashTendered] = useState('');

  const cardHolder = customerName || 'VALUED CUSTOMER';

  useEffect(() => {
    const interval = setInterval(() => {
      setTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const formatTimer = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const cashChange = cashTendered
    ? Math.max(0, parseFloat(cashTendered) - totalAmount).toFixed(2)
    : '0.00';

  const merchantVpa = storeProfile?.merchant_upi_vpa?.trim() || '';
  const payeeName =
    storeProfile?.upi_payee_name?.trim() ||
    storeProfile?.store_name?.trim() ||
    'Pharmacy Store';
  const hasMerchantVpa = Boolean(merchantVpa);

  const upiIntentUrl = hasMerchantVpa
    ? `upi://pay?pa=${encodeURIComponent(merchantVpa)}&pn=${encodeURIComponent(
        payeeName
      )}&am=${totalAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Pharmacy POS Bill')}`
    : '';

  const qrCodeUrl = hasMerchantVpa
    ? `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
        upiIntentUrl
      )}&margin=8`
    : null;

  const handleConfirmPayment = (selectedCategory, providerLabel = selectedCategory) => {
    setIsProcessing(true);
    setTimeout(() => {
      const generatedTxn =
        utrRef.trim() ||
        `${providerLabel}/2026/${Math.floor(100000 + Math.random() * 900000)}`;
      setTxnId(generatedTxn);
      setIsProcessing(false);
      setPaymentSuccess(true);

      setTimeout(() => {
        onPaymentSuccess({
          payment_method: selectedCategory,
          payment_provider: providerLabel,
          transaction_id: generatedTxn,
          cash_tendered:
            selectedCategory === 'CASH' && cashTendered ? parseFloat(cashTendered) : totalAmount,
          change_returned: selectedCategory === 'CASH' ? parseFloat(cashChange) : 0,
        });
      }, 650);
    }, 350);
  };

  return (
    <div className="p-6 overflow-y-auto space-y-5 flex-1">
      <div className="p-4 rounded-2xl bg-surface-tint border border-emerald-200 flex items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold text-emerald-900 uppercase tracking-wider block">
            Total Payable Amount
          </span>
          <span className="text-2xl font-mono font-black text-ink">
            {formatMoney(totalAmount, storeProfile)}
          </span>
        </div>
        <div className="text-right text-[11px] text-emerald-900">
          <span className="block font-medium">Billed To:</span>
          <strong className="text-ink">{customerName || 'Walk-in Customer'}</strong>
        </div>
      </div>

      <div className={`grid ${isUpiRegion ? 'grid-cols-3' : 'grid-cols-2'} gap-2 p-1 bg-surface-muted rounded-2xl border border-border`}>
        {isUpiRegion && (
          <button
            type="button"
            onClick={() => {
              setMethod('UPI');
              setPaymentSuccess(false);
            }}
            aria-pressed={method === 'UPI'}
            className={`py-2.5 min-h-[40px] rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
              method === 'UPI' ? 'bg-surface text-ink shadow-2xs' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <QrCode className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
            <span>UPI / QR</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setMethod('CARD');
            setPaymentSuccess(false);
          }}
          aria-pressed={method === 'CARD'}
          className={`py-2.5 min-h-[40px] rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
            method === 'CARD' ? 'bg-surface text-ink shadow-2xs' : 'text-ink-muted hover:text-ink'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
          <span>Card Tap/Chip</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMethod('CASH');
            setPaymentSuccess(false);
          }}
          aria-pressed={method === 'CASH'}
          className={`py-2.5 min-h-[40px] rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
            method === 'CASH' ? 'bg-surface text-ink shadow-2xs' : 'text-ink-muted hover:text-ink'
          }`}
        >
          <Banknote className="w-3.5 h-3.5 text-warning" aria-hidden="true" />
          <span>Cash Tender</span>
        </button>
      </div>

      {method === 'UPI' && (
        <div className="text-center space-y-4 py-1">
          {!hasMerchantVpa ? (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs text-left flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <strong className="block">Merchant UPI VPA Not Configured</strong>
                <span>
                  Ask your Store Admin to set the pharmacy&apos;s bank-linked UPI ID in{' '}
                  <strong>Store, Currency &amp; Team</strong> settings before accepting UPI QR payments.
                </span>
              </div>
            </div>
          ) : (
            <>
              <div className="relative inline-block p-4 bg-surface rounded-3xl border border-border shadow-md">
                <img
                  src={qrCodeUrl}
                  alt="Dynamic Store UPI QR"
                  width="176"
                  height="176"
                  loading="lazy"
                  className="w-44 h-44 mx-auto rounded-xl"
                />
                <div className="absolute inset-x-0 bottom-1 flex justify-center">
                  <span className="text-[10px] font-mono font-bold bg-action text-white px-2.5 py-0.5 rounded-full shadow">
                    SCAN TO PAY {formatMoney(totalAmount, storeProfile)}
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-mono text-brand font-bold">
                  Settling directly to: {payeeName} ({merchantVpa})
                </p>
                <div className="flex items-center justify-center gap-1 text-[11px] font-mono text-ink-muted">
                  <span>QR expires in:</span>
                  <strong className="text-danger">{formatTimer(timer)}</strong>
                </div>
              </div>
            </>
          )}

          <input
            type="text"
            aria-label="12-digit UPI UTR reference"
            value={utrRef}
            onChange={(e) => setUtrRef(e.target.value)}
            placeholder="Optional: Enter 12-digit UPI UTR / Ref from Soundbox or App"
            className={`${INPUT_FIELD_CLASS} font-mono`}
          />

          <div className="grid grid-cols-4 gap-2">
            {[
              { label: 'Google Pay', key: 'GPay', badge: 'G', cls: 'text-blue-700 bg-slate-100' },
              { label: 'PhonePe', key: 'PhonePe', badge: 'Pe', cls: 'text-purple-700 bg-purple-50' },
              { label: 'Paytm', key: 'Paytm', badge: 'Pay', cls: 'text-sky-700 bg-sky-50' },
              { label: 'BHIM UPI', key: 'BHIM_UPI', badge: 'UPI', cls: 'text-amber-800 bg-amber-50' },
            ].map((app) => (
              <button
                key={app.key}
                type="button"
                disabled={!hasMerchantVpa || isProcessing}
                onClick={() => handleConfirmPayment('UPI', app.key)}
                className="p-2.5 min-h-[60px] rounded-xl border border-border hover:border-brand bg-surface hover:bg-surface-subtle transition-colors shadow-2xs flex flex-col items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <div className={`w-7 h-7 rounded-full flex items-center justify-center font-black text-[10px] ${app.cls}`}>
                  {app.badge}
                </div>
                <span className="text-[10px] font-bold text-ink">{app.label}</span>
              </button>
            ))}
          </div>

          {paymentSuccess ? (
            <div
              role="status"
              className="p-3.5 bg-surface-tint border border-emerald-200 rounded-2xl text-emerald-900 text-xs font-bold flex items-center justify-center gap-2 animate-rise"
            >
              <CheckCircle2 className="w-4 h-4 text-brand" aria-hidden="true" />
              <span>Payment Recorded ({txnId})</span>
            </div>
          ) : (
            <Button
              variant="brand"
              size="lg"
              onClick={() => handleConfirmPayment('UPI', 'UPI')}
              disabled={isProcessing || !hasMerchantVpa}
              className="w-full shadow-md"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Recording UPI Checkout...</span>
                </>
              ) : (
                <>
                  <Smartphone className="w-4 h-4" aria-hidden="true" />
                  <span>Confirm UPI Payment Received</span>
                </>
              )}
            </Button>
          )}
        </div>
      )}

      {method === 'CARD' && (
        <div className="space-y-4 py-1">
          <div className="p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white shadow-xl space-y-4">
            <div className="flex justify-between items-center text-xs">
              <span className="font-bold tracking-widest text-emerald-400">POS CARD / EDC TERMINAL</span>
              <span className="font-mono text-[10px] bg-white/10 px-2 py-0.5 rounded">EMV / NFC</span>
            </div>
            <div className="font-mono text-lg tracking-widest text-slate-200 py-1">
              •••• •••• •••• POS
            </div>
            <div className="flex justify-between items-end text-xs">
              <div>
                <span className="text-[9px] text-slate-400 block uppercase">Customer</span>
                <span className="font-bold">{cardHolder}</span>
              </div>
              <div>
                <span className="text-[9px] text-slate-400 block uppercase">Total</span>
                <span className="font-mono font-bold">{formatMoney(totalAmount, storeProfile)}</span>
              </div>
            </div>
          </div>

          <input
            type="text"
            aria-label="EDC terminal approval code or RRN"
            value={utrRef}
            onChange={(e) => setUtrRef(e.target.value)}
            placeholder="Optional: EDC Terminal Approval Code / RRN"
            className={`${INPUT_FIELD_CLASS} font-mono`}
          />

          {paymentSuccess ? (
            <div
              role="status"
              className="p-3 bg-surface-tint border border-emerald-200 rounded-2xl text-emerald-900 text-xs font-bold flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-brand" aria-hidden="true" />
              <span>Card Payment Recorded! Ref: {txnId}</span>
            </div>
          ) : (
            <Button
              variant="primary"
              size="lg"
              onClick={() => handleConfirmPayment('CARD', 'EMV_CARD')}
              disabled={isProcessing}
              className="w-full shadow-md"
            >
              <CreditCard className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Confirm Card Paid ({formatMoney(totalAmount, storeProfile)})</span>
            </Button>
          )}
        </div>
      )}

      {method === 'CASH' && (
        <div className="space-y-4 py-1">
          <div>
            <label htmlFor="pos-cash-tendered" className="block text-xs font-bold text-ink mb-1">
              Cash Received ({storeProfile?.currency_symbol || '₹'})
            </label>
            <input
              id="pos-cash-tendered"
              type="number"
              placeholder={`e.g. ${Math.ceil(totalAmount / 10) * 10}`}
              value={cashTendered}
              onChange={(e) => setCashTendered(e.target.value)}
              className={`${INPUT_FIELD_CLASS} p-3 font-mono text-lg font-bold`}
            />
          </div>

          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider block">
                Change to Return
              </span>
              <span className="text-xl font-mono font-black text-amber-950">
                {formatMoney(cashChange, storeProfile)}
              </span>
            </div>
            <Banknote className="w-8 h-8 text-warning opacity-70" aria-hidden="true" />
          </div>

          {paymentSuccess ? (
            <div
              role="status"
              className="p-3 bg-surface-tint border border-emerald-200 rounded-2xl text-emerald-900 text-xs font-bold flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-brand" aria-hidden="true" />
              <span>Cash Tender Recorded! Receipt Ready</span>
            </div>
          ) : (
            <Button
              variant="primary"
              size="lg"
              onClick={() => handleConfirmPayment('CASH', 'CASH')}
              disabled={isProcessing || (cashTendered && parseFloat(cashTendered) < totalAmount)}
              className="w-full shadow-md"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Confirm Cash Tender &amp; Print Receipt</span>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export default function PaymentGatewayModal({
  isOpen,
  onClose,
  totalAmount,
  onPaymentSuccess,
  customerName,
  initialMethod = 'UPI',
  storeProfile,
}) {
  const currencyCode = storeProfile?.currency_code || 'INR';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="payment-modal-title"
      maxWidthClass="max-w-lg"
      header={
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-brand flex items-center justify-center text-white shadow-2xs shrink-0">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="payment-modal-title" className="text-sm font-black text-ink leading-tight truncate">
              {storeProfile?.store_name || 'Batchwise'} Payment Terminal
            </h2>
            <p className="text-[11px] text-ink-muted truncate">
              Direct Store Settlement ({currencyCode}) • FEFO Verified
            </p>
          </div>
        </div>
      }
    >
      <PaymentGatewayContent
        key={`${initialMethod}-${totalAmount}`}
        totalAmount={totalAmount}
        onPaymentSuccess={onPaymentSuccess}
        customerName={customerName}
        initialMethod={initialMethod}
        storeProfile={storeProfile}
      />
    </Modal>
  );
}

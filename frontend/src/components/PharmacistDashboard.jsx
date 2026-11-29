import React, { useState, useEffect, useCallback } from 'react';
import api from '../api';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Card from './ui/Card';
import EmptyState from './ui/EmptyState';
import { CardListSkeleton } from './ui/Skeleton';
import ScrollReveal from './ui/ScrollReveal';
import { formatMoney } from '../utils/currency';
import { captureException } from '../utils/telemetry';
import { extractApiError } from '../utils/apiError';
import {
  AlertTriangle,
  FileCheck,
  CheckCircle2,
  ArrowRight,
  Tag,
  AlertCircle,
  Stethoscope,
  RefreshCw,
} from 'lucide-react';

export default function PharmacistDashboard({ onNavigate, storeProfile }) {
  const [nearExpiry, setNearExpiry] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyBatchId, setBusyBatchId] = useState(null);
  const [actionNotice, setActionNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const fetchNearExpiry = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.get('/inventory/batches/near-expiry/?days=90');
      setNearExpiry(res.data);
    } catch (err) {
      captureException(err, { scope: 'pharmacist_near_expiry' });
      setErrorMsg('Failed to fetch near-expiry batches.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get('/inventory/batches/near-expiry/?days=90')
      .then((res) => {
        if (active) setNearExpiry(res.data);
      })
      .catch((err) => {
        captureException(err, { scope: 'pharmacist_near_expiry' });
        if (active) setErrorMsg('Failed to fetch near-expiry batches.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleApplyDiscount = async (batch) => {
    setBusyBatchId(batch.id);
    setErrorMsg('');
    setActionNotice('');
    try {
      const res = await api.post(`/inventory/batches/${batch.id}/apply-discount/`, {
        discount_percent: 20,
      });
      setActionNotice(
        `${res.data.message} New POS rate: ${formatMoney(res.data.batch.sale_rate, storeProfile)}`
      );
      await fetchNearExpiry();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Failed to apply discount.'));
    } finally {
      setBusyBatchId(null);
    }
  };

  const handleSupplierReturn = async (batch) => {
    setBusyBatchId(batch.id);
    setErrorMsg('');
    setActionNotice('');
    try {
      const res = await api.post(`/inventory/batches/${batch.id}/supplier-return/`, {
        quantity: batch.current_stock,
      });
      setActionNotice(
        `Debit Note ${res.data.return_note_id} persisted! Returned ${res.data.returned_quantity} units (${formatMoney(
          res.data.credit_amount,
          storeProfile
        )} supplier credit).`
      );
      await fetchNearExpiry();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Failed to process supplier return.'));
    } finally {
      setBusyBatchId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6 text-ink font-sans">
      <Card className="p-5 sm:p-6 rounded-3xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5 animate-rise">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-full sm:w-44 aspect-[16/9] rounded-2xl overflow-hidden border border-emerald-200 bg-surface-tint shrink-0 shadow-2xs">
            <img
              src="/images/dashboard-clinical.webp"
              alt="Clinical expiry governance and organized medicine shelf illustration"
              width="800"
              height="447"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-1.5">
            <Badge variant="brand">
              <Stethoscope className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clinical &amp; Expiry Governance Board</span>
            </Badge>
            <h1 className="text-xl sm:text-2xl font-black text-ink">Clinical &amp; Batch Decisions</h1>
            <p className="text-xs text-ink-muted max-w-xl leading-relaxed">
              Clearance discounts and supplier Debit Notes executed here immediately persist to PostgreSQL with immutable StockMovement audit logs.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex items-center gap-2 w-full lg:w-auto shrink-0">
          <Button variant="primary" size="md" onClick={() => onNavigate('billing')}>
            <span>Counter Billing</span>
            <ArrowRight className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          </Button>
          <Button variant="secondary" size="md" onClick={() => onNavigate('ai-purchases')}>
            <span>Verify AI Purchases</span>
          </Button>
        </div>
      </Card>

      {actionNotice && (
        <div
          role="status"
          className="p-4 bg-surface-tint border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-bold flex items-center gap-2 animate-rise shadow-2xs"
        >
          <CheckCircle2 className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
          <span>{actionNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-bold flex flex-wrap items-center justify-between gap-3 shadow-2xs"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-danger shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={fetchNearExpiry}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      <ScrollReveal variant="up" delay={40}>
        <Card className="rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <div
              aria-hidden="true"
              className="w-9 h-9 rounded-xl bg-amber-50 text-warning flex items-center justify-center border border-amber-200"
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-ink text-base">Near-Expiry Decision Board (&lt; 90 Days)</h2>
              <p className="text-xs text-ink-muted">
                Action required before drug reaches 0-day POS lockout
              </p>
            </div>
          </div>
          <Badge variant="warning" className="font-mono px-3 py-1 text-xs">
            {nearExpiry.length} Actionable Batch(es)
          </Badge>
        </div>

        {loading ? (
          <CardListSkeleton rows={3} />
        ) : nearExpiry.length === 0 ? (
          <EmptyState
            imageSrc="/images/dashboard-clinical.webp"
            imageAlt="Fresh clinical medicine stock shelf illustration"
            imageWidth={800}
            imageHeight={447}
            title="All store stock is currently fresh"
            description="Zero batches expiring within the next 90 days. Continue verifying incoming AI purchase invoices."
            actionLabel="Open Batch Ledger"
            onAction={() => onNavigate('inventory')}
          />
        ) : (
          <div className="space-y-3">
            {nearExpiry.map((batch, idx) => {
              const isBusy = busyBatchId === batch.id;
              const isCritical = batch.days_until_expiry <= 30;
              return (
                <ScrollReveal key={batch.id} variant="up" delay={Math.min(idx, 5) * 60}>
                  <div
                    className={`p-4 sm:p-5 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs ${
                      isCritical
                        ? 'bg-rose-50/40 border-rose-200'
                        : 'bg-surface-subtle border-border'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-ink text-base">{batch.product_name}</span>
                        <span className="text-xs font-mono font-bold bg-surface px-2 py-0.5 rounded border border-border text-ink">
                          {batch.batch_number}
                        </span>
                        <Badge variant={isCritical ? 'danger' : 'warning'} className="font-mono">
                          {batch.days_until_expiry}d left
                        </Badge>
                      </div>
                      <p className="text-xs text-ink-muted">
                        Expiry: <strong className="text-ink font-mono">{batch.expiry_date}</strong> • Stock:{' '}
                        <strong className="text-ink font-mono">{batch.current_stock}</strong> • Sale Rate:{' '}
                        <strong className="font-mono text-ink">
                          {formatMoney(batch.sale_rate, storeProfile)}
                        </strong>{' '}
                        (MRP {formatMoney(batch.mrp, storeProfile)})
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex items-center gap-2 shrink-0">
                      <Button
                        variant="warning"
                        size="md"
                        onClick={() => handleApplyDiscount(batch)}
                        disabled={isBusy}
                      >
                        <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isBusy ? 'Saving...' : 'Apply 20% Clearance'}</span>
                      </Button>
                      <Button
                        variant="primary"
                        size="md"
                        onClick={() => handleSupplierReturn(batch)}
                        disabled={isBusy}
                      >
                        <FileCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>{isBusy ? 'Processing...' : 'Supplier Return Note'}</span>
                      </Button>
                    </div>
                  </div>
                </ScrollReveal>
              );
            })}
          </div>
        )}
        </Card>
      </ScrollReveal>
    </div>
  );
}

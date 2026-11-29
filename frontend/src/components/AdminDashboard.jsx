import React, { useState, useEffect, useCallback } from 'react';
import api from '../api';
import StoreSettingsModal from './StoreSettingsModal';
import SubscriptionModal from './SubscriptionModal';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Card from './ui/Card';
import StatCard from './ui/StatCard';
import EmptyState from './ui/EmptyState';
import { DashboardSkeleton } from './ui/Skeleton';
import ScrollReveal from './ui/ScrollReveal';
import { formatMoney } from '../utils/currency';
import { captureException } from '../utils/telemetry';
import {
  formatSubscriptionStatusLabel,
  getSubscriptionBadgeVariant,
} from '../utils/subscriptionPlans';
import {
  TrendingUp,
  Wallet,
  AlertTriangle,
  ArrowUpRight,
  Receipt,
  Bot,
  Calendar,
  PieChart,
  Activity,
  Building2,
  Crown,
  RefreshCw,
} from 'lucide-react';

export default function AdminDashboard({ onNavigate, storeProfile, onStoreUpdated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSubscriptionOpen, setIsSubscriptionOpen] = useState(false);
  const [todayStr] = useState(() =>
    new Date().toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  );

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const summaryRes = await api.get('/inventory/dashboard-summary/');
      setData(summaryRes.data);
    } catch (err) {
      captureException(err, { scope: 'admin_dashboard_summary' });
      setErrorMsg('Unable to load store telemetry. Check connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get('/inventory/dashboard-summary/')
      .then((summaryRes) => {
        if (active) setData(summaryRes.data);
      })
      .catch((err) => {
        captureException(err, { scope: 'admin_dashboard_summary' });
        if (active) setErrorMsg('Unable to load store telemetry. Check connection and try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <DashboardSkeleton />;
  }

  const kpis = data?.kpis || {};
  const trend7d = data?.revenue_trend_7d || [];
  const proposals = data?.expiry_proposals || [];
  const recentSales = data?.recent_sales || [];

  const maxTrendRev = Math.max(1, ...trend7d.map((d) => d.revenue || 0));
  const totalUnits = kpis.total_units || 0;
  const safeUnits = kpis.safe_units || 0;
  const nearUnits = kpis.near_expiry_units || 0;
  const expiredUnits = kpis.expired_units || 0;

  const safePct = totalUnits > 0 ? Math.round((safeUnits / totalUnits) * 100) : 100;
  const nearPct = totalUnits > 0 ? Math.round((nearUnits / totalUnits) * 100) : 0;
  const expiredPct = totalUnits > 0 ? Math.max(0, 100 - safePct - nearPct) : 0;

  const revDelta = Number(kpis.revenue_change_pct || 0);
  const donutCircumference = 2 * Math.PI * 44;
  const safeArc = (safePct / 100) * donutCircumference;
  const nearArc = (nearPct / 100) * donutCircumference;
  const expiredArc = (expiredPct / 100) * donutCircumference;

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6 text-ink font-sans">
      {/* Admin Store Command Banner */}
      <Card className="p-5 sm:p-6 rounded-3xl flex flex-col lg:flex-row lg:items-center justify-between gap-5 animate-rise">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-full sm:w-36 aspect-[16/9] rounded-2xl overflow-hidden border border-emerald-200 bg-surface-tint shrink-0 shadow-2xs">
            <img
              src="/images/dashboard-clinical.webp"
              alt="Pharmacy store shelf health and telemetry overview"
              width="800"
              height="447"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-ink">
                {storeProfile?.store_name || 'Overview'}
              </h1>
              <Badge variant="brand">LIVE TELEMETRY</Badge>
              <Badge
                variant={getSubscriptionBadgeVariant(storeProfile?.subscription_status)}
              >
                {storeProfile?.subscription_plan && storeProfile.subscription_plan !== 'TRIAL'
                  ? `${storeProfile.subscription_plan} • ${formatSubscriptionStatusLabel(
                      storeProfile.subscription_status
                    )}`
                  : formatSubscriptionStatusLabel(storeProfile?.subscription_status)}
              </Badge>
            </div>
            <p className="text-xs text-ink-muted">
              Currency: <strong className="text-ink">{storeProfile?.currency_code || 'INR'}</strong> •{' '}
              Low-stock SKUs: <strong className="text-ink font-mono">{kpis.low_stock_count ?? 0}</strong> •{' '}
              Date: <strong className="text-ink">{todayStr}</strong>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:flex lg:flex-wrap items-center gap-2">
          <div className="hidden xl:flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-surface-subtle border border-border text-xs text-ink-muted font-semibold">
            <Calendar className="w-3.5 h-3.5 text-ink-subtle" aria-hidden="true" />
            <span>{todayStr}</span>
          </div>
          <Button variant="primary" size="md" onClick={() => onNavigate('billing')}>
            <span>Open POS Counter</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          </Button>
          <Button variant="secondary" size="md" onClick={() => onNavigate('ai-purchases')}>
            <Bot className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
            <span>AI Ingestion</span>
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => setIsSubscriptionOpen(true)}
            className="hover:bg-surface-tint hover:border-emerald-300"
          >
            <Crown className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
            <span>Plan &amp; Billing</span>
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => setIsSettingsOpen(true)}
            className="hover:bg-surface-tint hover:border-emerald-300"
          >
            <Building2 className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
            <span>Store &amp; Team</span>
            <span
              aria-label={
                storeProfile?.currency_code !== 'INR' || storeProfile?.merchant_upi_vpa
                  ? 'Store configured'
                  : 'Payment setup pending'
              }
              className={`w-2 h-2 rounded-full ${
                storeProfile?.currency_code !== 'INR' || storeProfile?.merchant_upi_vpa
                  ? 'bg-emerald-600'
                  : 'bg-amber-500'
              }`}
            />
          </Button>
        </div>
      </Card>

      {errorMsg && (
        <div
          role="alert"
          className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-danger shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={fetchDashboardData}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {/* KPI Bento Grid */}
      <ScrollReveal variant="up" delay={40}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          <StatCard
          label="Today's Revenue"
          icon={TrendingUp}
          tone="brand"
          value={formatMoney(kpis.today_revenue, storeProfile)}
          subtext={
            <div className="flex items-center gap-1.5">
              <span className={`font-bold ${revDelta >= 0 ? 'text-brand' : 'text-danger'}`}>
                {revDelta >= 0 ? `↑ ${revDelta}%` : `↓ ${Math.abs(revDelta)}%`}
              </span>
              <span>vs yesterday ({formatMoney(kpis.yesterday_revenue, storeProfile)})</span>
            </div>
          }
          footer={
            <div className="space-y-1">
              <div
                role="img"
                aria-label={`7-day revenue trend across ${trend7d.length} days`}
                className="h-9 w-full flex items-end gap-1"
              >
                {trend7d.map((day) => {
                  const heightPct =
                    day.revenue > 0 ? Math.max(18, Math.round((day.revenue / maxTrendRev) * 100)) : 10;
                  return (
                    <div
                      key={day.date}
                      title={`${day.label}: ${formatMoney(day.revenue, storeProfile)}`}
                      className={`flex-1 rounded-t transition-[height,background-color] duration-200 ${
                        day.revenue > 0 ? 'bg-brand hover:bg-brand-hover' : 'bg-slate-200'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  );
                })}
              </div>
              {trend7d.length > 0 && (
                <div className="flex justify-between text-[9px] font-mono text-ink-subtle">
                  <span>{trend7d[0]?.label}</span>
                  <span>7d trend</span>
                  <span>{trend7d[trend7d.length - 1]?.label}</span>
                </div>
              )}
            </div>
          }
        />

        <StatCard
          label="Inventory Valuation"
          icon={Wallet}
          tone="teal"
          value={formatMoney(kpis.total_inventory_valuation, storeProfile)}
          subtext={
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-accent">FEFO Active</span>
              <span>{kpis.total_batches ?? 0} active batches</span>
            </div>
          }
          footer={
            <div className="space-y-1.5">
              <div className="w-full bg-surface-muted h-1.5 rounded-full overflow-hidden">
                <div className="bg-accent h-full rounded-full" style={{ width: `${safePct}%` }} />
              </div>
              <div className="flex justify-between text-[10px] text-ink-muted font-mono">
                <span>{safeUnits} safe units</span>
                <span>{safePct}% shelf-safe</span>
              </div>
            </div>
          }
        />

        <StatCard
          label="Value at Risk (<90d)"
          icon={AlertTriangle}
          tone="warning"
          value={
            <span className="text-warning">
              {formatMoney(kpis.near_expiry_value_at_risk, storeProfile)}
            </span>
          }
          subtext={
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-amber-800">{kpis.near_expiry_batches ?? 0} Batch(es)</span>
              <span>Expired: {formatMoney(kpis.expired_stock_value, storeProfile)}</span>
            </div>
          }
          footer={
            <Button
              variant="warning"
              size="sm"
              onClick={() => onNavigate('clinical')}
              className="w-full"
            >
              <span>Open Clinical Returns</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          }
        />

        <StatCard
          label="Store Health Index"
          icon={Activity}
          tone="brand"
          value={
            <span>
              {kpis.health_score ?? 100}
              <span className="text-sm font-normal text-ink-muted">/100</span>
            </span>
          }
          subtext={
            <div className="flex items-center gap-1.5">
              <span
                className={`font-bold ${
                  (kpis.health_score ?? 100) >= 85 ? 'text-brand' : 'text-warning'
                }`}
              >
                {(kpis.health_score ?? 100) >= 85 ? 'Optimal' : 'Attention Needed'}
              </span>
              <span>{totalUnits} total units</span>
            </div>
          }
          footer={
            <div className="flex gap-0.5 h-2 rounded-full overflow-hidden bg-surface-muted">
              <div className="bg-brand" style={{ width: `${safePct}%` }} title="Safe Batches" />
              <div className="bg-amber-400" style={{ width: `${nearPct}%` }} title="Near Expiry" />
              <div className="bg-rose-500" style={{ width: `${expiredPct}%` }} title="Expired" />
            </div>
          }
        />
        </div>
      </ScrollReveal>

      {/* Main Analytics & Action Feeds */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          {/* Expiry Mitigation Proposals */}
          <ScrollReveal variant="up" delay={80}>
            <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-brand" aria-hidden="true" />
                <h2 className="font-bold text-sm text-ink">Expiry Mitigation Proposals</h2>
              </div>
              <Badge variant="warning" className="font-mono">
                {proposals.length} Actionable Batch(es)
              </Badge>
            </div>

            {proposals.length === 0 ? (
              <EmptyState
                imageSrc="/images/dashboard-clinical.webp"
                imageAlt="Healthy pharmacy inventory shelf illustration"
                imageWidth={800}
                imageHeight={447}
                title="All store batches are safe"
                description="Zero batches expiring within the next 90 days. Stock shelf health is 100% clear."
                actionLabel="Inspect Batch Ledger"
                onAction={() => onNavigate('inventory')}
              />
            ) : (
              <div className="space-y-3">
                {proposals.map((item) => (
                  <div
                    key={`${item.batch_number}-${item.product_name}`}
                    className="p-4 rounded-xl bg-surface-subtle border border-border space-y-2 hover:border-emerald-300 transition-[border-color] duration-150"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <h3 className="font-bold text-ink text-sm">{item.product_name}</h3>
                        <p className="text-xs text-ink-muted font-mono">
                          Batch: <span className="text-ink font-bold">{item.batch_number}</span> •{' '}
                          {item.stock} units
                        </p>
                      </div>
                      <Badge variant="warning" className="font-mono shrink-0">
                        {item.days_left}d remaining
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between pt-2 border-t border-border/70 text-xs gap-2">
                      <p className="text-ink font-medium">
                        <strong className="text-brand">Action:</strong> {item.suggested_action}
                      </p>
                      <span className="font-bold text-danger font-mono shrink-0">
                        Risk: {formatMoney(item.value_at_risk, storeProfile)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            </Card>
          </ScrollReveal>

          {/* Accessible SVG Stock Composition Donut */}
          <ScrollReveal variant="scale" delay={120}>
            <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <PieChart className="w-4 h-4 text-accent" aria-hidden="true" />
                <h2 className="font-bold text-sm text-ink">Live Batch Stock Composition</h2>
              </div>
              <span className="text-[11px] font-semibold text-ink-muted">FEFO Partitioned</span>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
                <svg
                  viewBox="0 0 112 112"
                  className="w-32 h-32 -rotate-90"
                  role="img"
                  aria-label={`Stock health: ${safePct}% safe, ${nearPct}% near expiry, ${expiredPct}% expired`}
                >
                  <circle
                    cx="56"
                    cy="56"
                    r="44"
                    fill="none"
                    stroke="#f1f5f9"
                    strokeWidth="16"
                  />
                  {safeArc > 0 && (
                    <circle
                      cx="56"
                      cy="56"
                      r="44"
                      fill="none"
                      stroke="#047857"
                      strokeWidth="16"
                      strokeDasharray={`${safeArc} ${donutCircumference}`}
                      strokeDashoffset={0}
                    />
                  )}
                  {nearArc > 0 && (
                    <circle
                      cx="56"
                      cy="56"
                      r="44"
                      fill="none"
                      stroke="#d97706"
                      strokeWidth="16"
                      strokeDasharray={`${nearArc} ${donutCircumference}`}
                      strokeDashoffset={-safeArc}
                    />
                  )}
                  {expiredArc > 0 && (
                    <circle
                      cx="56"
                      cy="56"
                      r="44"
                      fill="none"
                      stroke="#dc2626"
                      strokeWidth="16"
                      strokeDasharray={`${expiredArc} ${donutCircumference}`}
                      strokeDashoffset={-(safeArc + nearArc)}
                    />
                  )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-lg font-black text-ink font-mono leading-none">
                    {kpis.total_batches ?? 0}
                  </span>
                  <span className="text-[9px] text-ink-muted uppercase font-bold mt-1">
                    Batches
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 text-xs flex-1 w-full">
                <div className="flex items-center justify-between p-2 rounded-lg bg-surface-subtle border border-border">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-brand shrink-0" aria-hidden="true" />
                    <span className="text-ink font-medium">Safe Batches (&gt;90d)</span>
                  </div>
                  <span className="font-mono font-bold text-ink">
                    {safeUnits} units ({safePct}%)
                  </span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-surface-subtle border border-border">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                    <span className="text-ink font-medium">Near Expiry (&lt;90d)</span>
                  </div>
                  <span className="font-mono font-bold text-warning">
                    {nearUnits} units ({nearPct}%)
                  </span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-surface-subtle border border-border">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-danger shrink-0" aria-hidden="true" />
                    <span className="text-ink font-medium">Expired Stock (Locked)</span>
                  </div>
                  <span className="font-mono font-bold text-danger">
                    {expiredUnits} units ({expiredPct}%)
                  </span>
                </div>
              </div>
            </div>
            </Card>
          </ScrollReveal>
        </div>

        {/* Live Counter Bills Feed */}
        <div className="lg:col-span-5 space-y-4">
          <ScrollReveal variant="up" delay={120}>
            <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-brand" aria-hidden="true" />
                <h2 className="font-bold text-sm text-ink">Recent POS Invoices</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('billing')}
                className="text-xs font-bold text-brand hover:underline inline-flex items-center gap-1 min-h-[36px] px-1 cursor-pointer"
              >
                <span>Counter POS</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {recentSales.length === 0 ? (
              <EmptyState
                imageSrc="/images/pos-checkout.webp"
                imageAlt="Pharmacy POS scanner and verified checkout receipt"
                imageWidth={800}
                imageHeight={597}
                title="No invoices recorded yet"
                description="Completed counter checkout bills appear here with payment rails and FEFO batch references."
                actionLabel="Open POS Counter"
                onAction={() => onNavigate('billing')}
              />
            ) : (
              <div className="divide-y divide-border text-xs">
                {recentSales.map((sale, idx) => (
                  <div
                    key={sale.invoice_number || idx}
                    className="py-3 flex justify-between items-center gap-3"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-ink block truncate">
                        {sale.invoice_number}
                      </span>
                      <p className="text-ink-muted text-[11px] mt-0.5 truncate">
                        {sale.customer__name || 'Walk-in'} •{' '}
                        <span className="text-brand font-bold">
                          {sale.payment_method}
                          {sale.payment_provider && sale.payment_provider !== sale.payment_method
                            ? ` (${sale.payment_provider})`
                            : ''}
                        </span>
                      </p>
                    </div>
                    <span className="font-mono font-black text-sm text-ink shrink-0">
                      {formatMoney(sale.total_amount, storeProfile)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            </Card>
          </ScrollReveal>
        </div>
      </div>

      <StoreSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onSaved={(updated) => {
          if (onStoreUpdated) onStoreUpdated(updated);
        }}
      />

      <SubscriptionModal
        isOpen={isSubscriptionOpen}
        onClose={() => setIsSubscriptionOpen(false)}
        storeProfile={storeProfile}
        onSubscriptionUpdated={(updated) => {
          if (onStoreUpdated) onStoreUpdated(updated);
        }}
      />
    </div>
  );
}

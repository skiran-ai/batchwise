import React, { useState, useEffect, useCallback } from 'react';
import api from '../api';
import Button, { INPUT_FIELD_CLASS } from './ui/Button';
import Card from './ui/Card';
import StatCard from './ui/StatCard';
import EmptyState from './ui/EmptyState';
import { CardListSkeleton } from './ui/Skeleton';
import ScrollReveal from './ui/ScrollReveal';
import BatchStatusBadge from './BatchStatusBadge';
import { formatMoney } from '../utils/currency';
import { captureException } from '../utils/telemetry';
import { extractApiError } from '../utils/apiError';
import {
  Layers,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Search,
  Calendar,
  Package,
  Trash2,
  RefreshCw,
} from 'lucide-react';

function getBatchEndpoint(filterType) {
  if (filterType === 'near-expiry') return '/inventory/batches/near-expiry/';
  if (filterType === 'expired') return '/inventory/batches/expired/';
  return '/inventory/batches/';
}

export default function BatchInventory({ storeProfile, userRole, onNavigatePurchases }) {
  const [batches, setBatches] = useState([]);
  const [filterType, setFilterType] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');

  const fetchBatches = useCallback(async (targetFilter = filterType) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.get(getBatchEndpoint(targetFilter));
      setBatches(res.data);
    } catch (err) {
      captureException(err, { scope: 'fetch_batches' });
      setErrorMsg('Unable to fetch batch inventory ledger.');
    } finally {
      setLoading(false);
    }
  }, [filterType]);

  useEffect(() => {
    let active = true;
    api
      .get(getBatchEndpoint(filterType))
      .then((res) => {
        if (active) setBatches(res.data);
      })
      .catch((err) => {
        captureException(err, { scope: 'fetch_batches' });
        if (active) setErrorMsg('Unable to fetch batch inventory ledger.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filterType]);

  const handleSelectFilter = (nextFilter) => {
    if (nextFilter === filterType) return;
    setLoading(true);
    setErrorMsg('');
    setFilterType(nextFilter);
  };

  const handleDisposeExpired = async (batch) => {
    setErrorMsg('');
    try {
      const res = await api.post(`/inventory/batches/${batch.id}/dispose-expired/`, {});
      setNotice(res.data.message);
      await fetchBatches();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Could not dispose expired batch.'));
    }
  };

  const filteredBatches = batches.filter((b) => {
    const q = searchTerm.toLowerCase();
    return (
      b.product_name?.toLowerCase().includes(q) ||
      b.generic_name?.toLowerCase().includes(q) ||
      b.batch_number?.toLowerCase().includes(q)
    );
  });

  const totalStock = batches.reduce((sum, b) => sum + (b.current_stock || 0), 0);
  const nearExpiryCount = batches.filter(
    (b) => b.days_until_expiry > 0 && b.days_until_expiry <= 90
  ).length;
  const expiredCount = batches.filter((b) => b.is_expired && b.current_stock > 0).length;

  const canDispose = userRole === 'ADMIN' || userRole === 'PHARMACIST';

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6 text-ink font-sans">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-rise">
        <StatCard
          label="Total Batches"
          icon={Layers}
          tone="neutral"
          value={batches.length}
          subtext="Partitioned stock ledger"
        />
        <StatCard
          label="Total Active Units"
          icon={Package}
          tone="brand"
          value={totalStock}
          subtext={<span className="text-brand font-semibold">FEFO validated</span>}
        />
        <StatCard
          label="Near Expiry (<90d)"
          icon={AlertTriangle}
          tone="warning"
          value={<span className="text-warning">{nearExpiryCount}</span>}
          subtext={<span className="text-warning font-medium">Requires return or discount</span>}
        />
        <StatCard
          label="Expired Batches"
          icon={XCircle}
          tone="danger"
          value={<span className="text-danger">{expiredCount}</span>}
          subtext="Auto-locked from POS"
        />
      </div>

      {notice && (
        <div
          role="status"
          className="p-3.5 bg-surface-tint border border-emerald-200 text-emerald-900 rounded-xl text-xs font-bold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-bold flex flex-wrap items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <Button variant="secondary" size="sm" onClick={() => fetchBatches()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      <Card className="p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative w-full lg:w-80">
          <label htmlFor="inventory-batch-search" className="sr-only">
            Search brand, generic salt, or batch number
          </label>
          <Search
            className="absolute left-3.5 top-3.5 text-ink-subtle w-4 h-4 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="inventory-batch-search"
            type="text"
            placeholder="Search brand, generic salt, or batch #..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className={`${INPUT_FIELD_CLASS} pl-9 pr-4`}
          />
        </div>

        <div className="flex flex-wrap gap-2 w-full lg:w-auto">
          <Button
            variant={filterType === 'all' ? 'primary' : 'secondary'}
            size="md"
            onClick={() => handleSelectFilter('all')}
            aria-pressed={filterType === 'all'}
            className="flex-1 sm:flex-initial"
          >
            All Batches
          </Button>
          <Button
            variant={filterType === 'near-expiry' ? 'warning' : 'secondary'}
            size="md"
            onClick={() => handleSelectFilter('near-expiry')}
            aria-pressed={filterType === 'near-expiry'}
            className="flex-1 sm:flex-initial"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-warning" aria-hidden="true" />
            <span>Near Expiry (&lt;90d)</span>
          </Button>
          <Button
            variant={filterType === 'expired' ? 'danger' : 'secondary'}
            size="md"
            onClick={() => handleSelectFilter('expired')}
            aria-pressed={filterType === 'expired'}
            className="flex-1 sm:flex-initial"
          >
            <XCircle className="w-3.5 h-3.5 text-danger" aria-hidden="true" />
            <span>Expired Stock</span>
          </Button>
        </div>
      </Card>

      {loading ? (
        <CardListSkeleton rows={4} />
      ) : filteredBatches.length === 0 ? (
        <EmptyState
          imageSrc="/images/dashboard-clinical.webp"
          imageAlt="Organized medicine bottles on pharmacy shelf"
          imageWidth={800}
          imageHeight={447}
          title="No batches match your filter"
          description="Ingest a distributor bill or clear active search filters to inspect batch stock."
          actionLabel={
            onNavigatePurchases && filterType === 'all' && !searchTerm
              ? '+ Ingest First Invoice via AI Purchases'
              : searchTerm
              ? 'Clear Search'
              : undefined
          }
          onAction={
            onNavigatePurchases && filterType === 'all' && !searchTerm
              ? onNavigatePurchases
              : searchTerm
              ? () => setSearchTerm('')
              : undefined
          }
        />
      ) : (
        <>
          {/* Mobile & Tablet Card Grid (< 1024px) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:hidden">
            {filteredBatches.map((batch, idx) => {
              const isExpired = batch.is_expired;

              return (
                <ScrollReveal key={batch.id} variant="up" delay={Math.min(idx, 5) * 50} className="h-full">
                  <Card className="h-full p-4 space-y-3 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="font-bold text-ink text-sm truncate">{batch.product_name}</h2>
                          <p className="text-[11px] text-ink-muted truncate">{batch.generic_name}</p>
                        </div>
                        <BatchStatusBadge batch={batch} />
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-surface-subtle p-3 rounded-xl border border-border">
                        <div>
                          <span className="text-[10px] text-ink-subtle block">Batch #</span>
                          <span className="font-mono font-bold text-ink">{batch.batch_number}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-ink-subtle block">Expiry</span>
                          <span className="font-mono text-ink">{batch.expiry_date}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-ink-subtle block">Stock / Sale</span>
                          <span className="font-mono font-bold text-ink">
                            {batch.current_stock} • {formatMoney(batch.sale_rate, storeProfile)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-ink-subtle block">Cost / MRP</span>
                          <span className="font-mono text-ink-muted">
                            {formatMoney(batch.purchase_rate, storeProfile)} /{' '}
                            {formatMoney(batch.mrp, storeProfile)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isExpired && batch.current_stock > 0 && canDispose && (
                      <Button
                        variant="danger"
                        size="md"
                        onClick={() => handleDisposeExpired(batch)}
                        className="w-full"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Dispose Expired Stock</span>
                      </Button>
                    )}
                  </Card>
                </ScrollReveal>
              );
            })}
          </div>

          {/* Desktop Data Table (>= 1024px) */}
          <ScrollReveal variant="up" delay={60}>
            <Card className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-subtle border-b border-border text-ink-subtle uppercase tracking-wider font-semibold text-[10px]">
                  <tr>
                    <th className="py-3.5 px-5">Medicine</th>
                    <th className="py-3.5 px-5">Batch #</th>
                    <th className="py-3.5 px-5">Expiry Date</th>
                    <th className="py-3.5 px-5">Status</th>
                    <th className="py-3.5 px-5">Stock</th>
                    <th className="py-3.5 px-5">Purchase</th>
                    <th className="py-3.5 px-5">Sale Rate</th>
                    <th className="py-3.5 px-5">MRP / Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-medium">
                  {filteredBatches.map((batch) => {
                    const isExpired = batch.is_expired;

                    return (
                      <tr key={batch.id} className="hover:bg-surface-subtle transition-colors">
                        <td className="py-3.5 px-5">
                          <span className="font-bold text-ink block">{batch.product_name}</span>
                          <span className="text-[11px] text-ink-muted">{batch.generic_name}</span>
                        </td>
                        <td className="py-3.5 px-5 font-mono text-ink">
                          <span className="bg-surface-muted px-2 py-0.5 rounded border border-border">
                            {batch.batch_number}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-ink">
                          <div className="flex items-center gap-1.5 font-mono">
                            <Calendar className="w-3.5 h-3.5 text-ink-subtle" aria-hidden="true" />
                            <span>{batch.expiry_date}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-5">
                          <BatchStatusBadge batch={batch} />
                        </td>
                        <td className="py-3.5 px-5 font-mono font-bold text-ink">
                          {batch.current_stock}
                        </td>
                        <td className="py-3.5 px-5 font-mono text-ink-muted">
                          {formatMoney(batch.purchase_rate, storeProfile)}
                        </td>
                        <td className="py-3.5 px-5 font-mono font-bold text-ink">
                          {formatMoney(batch.sale_rate, storeProfile)}
                        </td>
                        <td className="py-3.5 px-5 font-mono">
                          {isExpired && batch.current_stock > 0 && canDispose ? (
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => handleDisposeExpired(batch)}
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                              <span>Dispose</span>
                            </Button>
                          ) : (
                            <span className="text-ink-subtle line-through">
                              {formatMoney(batch.mrp, storeProfile)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </Card>
          </ScrollReveal>
        </>
      )}
    </div>
  );
}

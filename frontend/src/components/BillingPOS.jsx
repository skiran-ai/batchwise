import React, { useState, useEffect, useMemo } from 'react';
import api from '../api';
import ReceiptPrinter from './ReceiptPrinter';
import PaymentGatewayModal from './PaymentGatewayModal';
import Button, { INPUT_FIELD_CLASS } from './ui/Button';
import Badge from './ui/Badge';
import Card from './ui/Card';
import EmptyState from './ui/EmptyState';
import { CardListSkeleton } from './ui/Skeleton';
import ScrollReveal from './ui/ScrollReveal';
import { formatMoney } from '../utils/currency';
import { captureException, trackEvent } from '../utils/telemetry';
import {
  Search,
  ShoppingCart,
  CheckCircle,
  AlertTriangle,
  Plus,
  Minus,
  RotateCcw,
  CreditCard,
  ShieldAlert,
  Sparkles,
  RefreshCw,
  ArrowDown,
} from 'lucide-react';

export default function BillingPOS({ storeProfile }) {
  const [products, setProducts] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [prescriptionNumber, setPrescriptionNumber] = useState('');
  const [selectedMethod, setSelectedMethod] = useState(null);
  const [isGatewayOpen, setIsGatewayOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searching, setSearching] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [lastInvoice, setLastInvoice] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const defaultPaymentMethod =
    storeProfile?.currency_code && storeProfile.currency_code !== 'INR' ? 'CARD' : 'UPI';
  const paymentMethod = selectedMethod ?? defaultPaymentMethod;

  const fetchProductsList = async (query) => {
    setSearching(true);
    setFetchError('');
    try {
      const res = await api.get(`/inventory/products/?search=${encodeURIComponent(query)}`);
      setProducts(res.data);
    } catch (err) {
      captureException(err, { scope: 'pos_fetch_products' });
      setFetchError('Could not load pharmacy catalog.');
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    let active = true;
    const delayDebounce = setTimeout(async () => {
      try {
        const res = await api.get(`/inventory/products/?search=${encodeURIComponent(searchTerm)}`);
        if (active) {
          setProducts(res.data);
          setFetchError('');
        }
      } catch (err) {
        captureException(err, { scope: 'pos_fetch_products' });
        if (active) setFetchError('Could not load pharmacy catalog.');
      } finally {
        if (active) setSearching(false);
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(delayDebounce);
    };
  }, [searchTerm]);

  const hasRestrictedInCart = useMemo(() => cart.some((item) => item.is_restricted), [cart]);

  const addToCart = (product, batch) => {
    setErrorMsg('');
    const existingIndex = cart.findIndex((item) => item.batch_id === batch.id);

    if (existingIndex > -1) {
      const updatedCart = [...cart];
      if (updatedCart[existingIndex].quantity + 1 > batch.current_stock) {
        setErrorMsg(`Cannot exceed available stock (${batch.current_stock}) for batch ${batch.batch_number}`);
        return;
      }
      updatedCart[existingIndex].quantity += 1;
      setCart(updatedCart);
    } else {
      if (batch.current_stock < 1) {
        setErrorMsg(`Batch ${batch.batch_number} is out of stock.`);
        return;
      }
      setCart([
        ...cart,
        {
          product_name: product.name,
          generic_name: product.generic_name,
          is_restricted: Boolean(product.is_restricted),
          batch_id: batch.id,
          batch_number: batch.batch_number,
          expiry_date: batch.expiry_date,
          sale_rate: parseFloat(batch.sale_rate),
          max_stock: batch.current_stock,
          quantity: 1,
        },
      ]);
    }
  };

  const handleSearchKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    const inStockMatches = products.filter((p) => p.batches && p.batches.length > 0);
    if (inStockMatches.length === 1) {
      e.preventDefault();
      addToCart(inStockMatches[0], inStockMatches[0].batches[0]);
      setSearchTerm('');
    }
  };

  const updateQuantity = (index, delta) => {
    const updated = [...cart];
    const item = updated[index];
    const newQty = item.quantity + delta;
    if (newQty <= 0) {
      updated.splice(index, 1);
    } else if (newQty > item.max_stock) {
      setErrorMsg(`Maximum stock available for ${item.batch_number} is ${item.max_stock}`);
      return;
    } else {
      item.quantity = newQty;
    }
    setCart(updated);
  };

  const totalAmount = cart.reduce((sum, item) => sum + item.sale_rate * item.quantity, 0);
  const totalCartUnits = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleProceedToGateway = () => {
    setErrorMsg('');
    if (hasRestrictedInCart && (!doctorName.trim() || !prescriptionNumber.trim())) {
      setErrorMsg('Prescription Drug Alert: Doctor Name and Rx Number are mandatory before billing restricted medicines.');
      return;
    }
    setIsGatewayOpen(true);
  };

  const handlePaymentSuccess = async (paymentData) => {
    setLoading(true);
    setErrorMsg('');
    setLastInvoice(null);
    setIsGatewayOpen(false);

    try {
      const payload = {
        customer_name: customerName || 'Walk-in Customer',
        customer_phone: customerPhone,
        payment_method: paymentData.payment_method || paymentMethod,
        payment_provider: paymentData.payment_provider || '',
        payment_reference: paymentData.transaction_id || '',
        cash_tendered: paymentData.cash_tendered ?? null,
        change_returned: paymentData.change_returned ?? null,
        doctor_name: doctorName.trim(),
        prescription_number: prescriptionNumber.trim(),
        items: cart.map((i) => ({ batch_id: i.batch_id, quantity: i.quantity })),
      };

      const res = await api.post('/sales/orders/checkout/', payload);

      const enrichedInvoice = {
        ...res.data,
        transaction_id: res.data.payment_reference || paymentData.transaction_id,
        cash_tendered: res.data.cash_tendered ?? paymentData.cash_tendered,
        change_returned: res.data.change_returned ?? paymentData.change_returned,
        payment_method: res.data.payment_method || paymentData.payment_method,
        payment_provider: res.data.payment_provider || paymentData.payment_provider,
      };

      setLastInvoice(enrichedInvoice);
      trackEvent('pos_sale_completed', { payment_method: enrichedInvoice.payment_method });
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setDoctorName('');
      setPrescriptionNumber('');

      await fetchProductsList(searchTerm);
    } catch (err) {
      captureException(err, { scope: 'pos_checkout' });
      setErrorMsg(err.response?.data?.error || 'Checkout failed. Please verify batch status and Rx details.');
    } finally {
      setLoading(false);
    }
  };

  const jumpToCart = () => {
    document.getElementById('pos-current-bill')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const isIndiaStore = (storeProfile?.currency_code || 'INR') === 'INR';
  const methodOptions = isIndiaStore ? ['UPI', 'CASH', 'CARD'] : ['CARD', 'CASH', 'UPI'];

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 pb-28 lg:pb-10 text-ink font-sans space-y-6">
      {/* Counter Header */}
      <Card className="p-5 sm:p-6 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-rise">
        <div className="flex items-center gap-4">
          <div className="hidden sm:block w-24 aspect-[4/3] rounded-2xl overflow-hidden border border-border bg-surface-subtle shrink-0">
            <img
              src="/images/pos-checkout.webp"
              alt="Counter POS scanner and FEFO batch verification"
              width="800"
              height="597"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-ink tracking-tight">Counter POS</h1>
              <Badge variant="brand">FEFO AUTOMATED</Badge>
            </div>
            <p className="text-xs text-ink-muted mt-0.5 max-w-xl">
              Real-time batch allocation, Schedule H Rx verification, and row-locked atomic checkout
            </p>
          </div>
        </div>

        {lastInvoice && (
          <Button variant="secondary" size="md" onClick={() => setLastInvoice(null)}>
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Sale Entry</span>
          </Button>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Drug & Batch Catalog */}
        <div className="lg:col-span-7 space-y-4">
          <Card className="p-4">
            <label htmlFor="pos-catalog-search" className="sr-only">
              Search brand, generic salt, or scan barcode
            </label>
            <div className="relative">
              <Search className="absolute left-3.5 top-3.5 text-ink-subtle w-4 h-4 pointer-events-none" aria-hidden="true" />
              <input
                id="pos-catalog-search"
                type="text"
                placeholder="Search brand, generic salt, or scan barcode (Enter adds #1 FEFO match)..."
                value={searchTerm}
                onChange={(e) => {
                  setSearching(true);
                  setSearchTerm(e.target.value);
                }}
                onKeyDown={handleSearchKeyDown}
                className={`${INPUT_FIELD_CLASS} pl-10 pr-4 font-medium`}
              />
            </div>
          </Card>

          <div className="space-y-3">
            {fetchError ? (
              <div
                role="alert"
                className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs flex items-center justify-between gap-3"
              >
                <span className="font-semibold">{fetchError}</span>
                <Button variant="secondary" size="sm" onClick={() => fetchProductsList(searchTerm)}>
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </Button>
              </div>
            ) : searching ? (
              <CardListSkeleton rows={3} />
            ) : products.length === 0 ? (
              <EmptyState
                imageSrc="/images/pos-checkout.webp"
                imageAlt="Pharmacy POS medicine barcode search"
                imageWidth={800}
                imageHeight={597}
                title="No matching medicines found"
                description="Try searching by generic salt name or clear your filter to browse active pharmacy inventory."
                actionLabel={searchTerm ? 'Clear Search' : undefined}
                onAction={
                  searchTerm
                    ? () => {
                        setSearching(true);
                        setSearchTerm('');
                      }
                    : undefined
                }
              />
            ) : (
              products.map((product, idx) => {
                const saltSubstitutes =
                  product.total_stock <= 0
                    ? products.filter(
                        (other) =>
                          other.id !== product.id &&
                          other.generic_name &&
                          other.generic_name.toLowerCase() === product.generic_name?.toLowerCase() &&
                          other.batches?.length > 0
                      )
                    : [];

                return (
                  <ScrollReveal key={product.id} variant="up" delay={Math.min(idx, 4) * 50}>
                    <Card interactive className="p-4 sm:p-5 space-y-3">
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-bold text-ink text-base">{product.name}</h2>
                            {product.is_restricted && <Badge variant="danger">Rx Required</Badge>}
                          </div>
                          <p className="text-xs text-ink-muted">
                            {product.generic_name} •{' '}
                            <span className="text-brand font-semibold">{product.category || 'Medicine'}</span>
                          </p>
                        </div>
                        <Badge
                          variant={
                            product.total_stock > 10
                              ? 'brand'
                              : product.total_stock > 0
                              ? 'warning'
                              : 'danger'
                          }
                          className="shrink-0 font-mono"
                        >
                          {product.total_stock} in stock
                        </Badge>
                      </div>

                      <div className="border-t border-border pt-3 space-y-2">
                        <span className="text-[10px] font-bold text-ink-subtle uppercase tracking-widest block">
                          Available Batches (FEFO Sorted)
                        </span>

                        {product.batches?.length > 0 ? (
                          <div className="space-y-2">
                            {product.batches.map((batch, batchIndex) => {
                              const isNear = batch.days_until_expiry > 0 && batch.days_until_expiry <= 90;
                              const isFefoFirst = batchIndex === 0;
                              return (
                                <div
                                  key={batch.id}
                                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                                    isFefoFirst
                                      ? 'bg-surface-tint/60 border-emerald-200'
                                      : 'bg-surface-subtle hover:bg-surface-muted/70 border-border'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center gap-2.5">
                                    {isFefoFirst && <Badge variant="brand">FEFO Next</Badge>}
                                    <span className="text-xs font-mono font-bold bg-surface px-2 py-0.5 rounded border border-border text-ink shadow-2xs">
                                      {batch.batch_number}
                                    </span>
                                    <span className="text-xs text-ink-muted">
                                      Exp: <strong className="text-ink font-mono">{batch.expiry_date}</strong> (
                                      <span className={isNear ? 'text-warning font-bold' : 'text-brand font-semibold'}>
                                        {batch.days_until_expiry}d left
                                      </span>)
                                    </span>
                                    <span className="text-xs font-mono text-ink font-medium">
                                      Stock: {batch.current_stock}
                                    </span>
                                  </div>

                                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                                    <span className="font-mono font-bold text-ink text-sm">
                                      {formatMoney(batch.sale_rate, storeProfile)}
                                    </span>
                                    <Button
                                      variant="primary"
                                      size="md"
                                      onClick={() => addToCart(product, batch)}
                                      disabled={batch.current_stock <= 0}
                                      aria-label={`Add ${product.name} batch ${batch.batch_number} to cart`}
                                      className="sm:min-h-[36px] sm:py-1.5"
                                    >
                                      + Add
                                    </Button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <p className="text-xs text-danger italic">No non-expired batches available</p>
                            {saltSubstitutes.length > 0 && (
                              <div className="p-3 rounded-xl bg-surface-tint border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="text-emerald-900 font-medium flex items-center gap-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" aria-hidden="true" />
                                  Same salt substitute available:{' '}
                                  <strong>{saltSubstitutes[0].name}</strong>
                                </span>
                                <Button
                                  variant="brand"
                                  size="sm"
                                  onClick={() => addToCart(saltSubstitutes[0], saltSubstitutes[0].batches[0])}
                                >
                                  + Add Substitute
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </Card>
                  </ScrollReveal>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Active Cart / Receipt */}
        <div id="pos-current-bill" className="lg:col-span-5 scroll-mt-24">
          {lastInvoice ? (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <span className="text-xs font-bold text-brand flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-brand" aria-hidden="true" />
                  Sale Transaction Completed
                </span>
                <span className="text-[11px] font-mono text-ink-muted">
                  Ref: {lastInvoice.invoice_number}
                </span>
              </div>

              <ReceiptPrinter
                invoice={lastInvoice}
                storeProfile={storeProfile}
                onTearOff={() => setLastInvoice(null)}
              />
            </Card>
          ) : (
            <Card className="p-5 space-y-4 lg:sticky lg:top-20">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-brand" aria-hidden="true" />
                  <h2 className="font-bold text-ink text-base">Current Bill</h2>
                </div>
                <Badge variant="neutral" className="font-mono">
                  {cart.length} item(s)
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div>
                  <label htmlFor="pos-customer-name" className="sr-only">
                    Patient or Customer Name
                  </label>
                  <input
                    id="pos-customer-name"
                    type="text"
                    placeholder="Patient / Customer Name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className={`${INPUT_FIELD_CLASS} font-medium`}
                  />
                </div>
                <div>
                  <label htmlFor="pos-customer-phone" className="sr-only">
                    Customer Phone Number
                  </label>
                  <input
                    id="pos-customer-phone"
                    type="text"
                    placeholder="Phone Number"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className={`${INPUT_FIELD_CLASS} font-medium`}
                  />
                </div>
              </div>

              {hasRestrictedInCart && (
                <div className="p-3 rounded-xl bg-rose-50/90 border border-rose-200 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 text-rose-800 font-bold">
                    <ShieldAlert className="w-4 h-4 text-danger shrink-0" aria-hidden="true" />
                    <span>Schedule H / Restricted Drug Compliance</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      aria-label="Prescribing Doctor Name"
                      placeholder="Prescribing Doctor Name *"
                      value={doctorName}
                      onChange={(e) => setDoctorName(e.target.value)}
                      className={`${INPUT_FIELD_CLASS} bg-surface border-rose-200`}
                    />
                    <input
                      type="text"
                      aria-label="Prescription Number"
                      placeholder="Prescription / Rx # *"
                      value={prescriptionNumber}
                      onChange={(e) => setPrescriptionNumber(e.target.value)}
                      className={`${INPUT_FIELD_CLASS} bg-surface border-rose-200 font-mono`}
                    />
                  </div>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-center gap-2 p-3 bg-rose-50 text-rose-800 rounded-xl text-xs font-medium border border-rose-200"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 text-danger" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="divide-y divide-border max-h-64 overflow-y-auto">
                {cart.length === 0 ? (
                  <div className="py-6 text-center text-ink-muted text-xs space-y-2">
                    <p className="font-semibold text-ink">Current bill is empty</p>
                    <p>Click &quot;+ Add&quot; on any FEFO batch to start checkout.</p>
                  </div>
                ) : (
                  cart.map((item, index) => (
                    <div key={item.batch_id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <h3 className="font-bold text-ink truncate">
                          {item.product_name}{' '}
                          {item.is_restricted && <span className="text-[10px] text-danger">(Rx)</span>}
                        </h3>
                        <p className="text-ink-muted font-mono text-[11px]">
                          Batch: {item.batch_number} • {formatMoney(item.sale_rate, storeProfile)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center border border-border rounded-xl bg-surface-subtle">
                          <button
                            type="button"
                            onClick={() => updateQuantity(index, -1)}
                            aria-label={`Decrease quantity of ${item.product_name}`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-ink-muted hover:text-ink transition-colors cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <span className="px-2 font-mono font-bold text-ink">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(index, 1)}
                            aria-label={`Increase quantity of ${item.product_name}`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-ink-muted hover:text-ink transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <span className="font-mono font-bold text-ink w-20 text-right">
                          {formatMoney(item.sale_rate * item.quantity, storeProfile)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="border-t border-border pt-3 space-y-1.5">
                <span className="text-[11px] font-bold text-ink-muted block">Payment Method</span>
                <div className="grid grid-cols-3 gap-2 text-xs font-bold">
                  {methodOptions.map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setSelectedMethod(method)}
                      aria-pressed={paymentMethod === method}
                      className={`py-2.5 min-h-[44px] rounded-xl border text-center transition-colors cursor-pointer ${
                        paymentMethod === method
                          ? 'bg-action text-white border-action font-black shadow-2xs'
                          : 'bg-surface-subtle border-border text-ink-muted hover:text-ink'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-border pt-3 space-y-3">
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-ink-muted font-medium">Total Payable</span>
                  <span className="text-2xl font-mono font-black text-ink">
                    {formatMoney(totalAmount, storeProfile)}
                  </span>
                </div>

                <Button
                  variant="brand"
                  size="lg"
                  onClick={handleProceedToGateway}
                  disabled={loading || cart.length === 0}
                  className="w-full shadow-md"
                >
                  <CreditCard className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {loading
                      ? 'Processing Transaction...'
                      : `Proceed to Payment (${formatMoney(totalAmount, storeProfile)}) →`}
                  </span>
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Sticky Mobile & Tablet Summary Bar (< 1024px) */}
      {cart.length > 0 && !lastInvoice && (
        <div className="lg:hidden fixed bottom-3 left-3 right-3 z-30">
          <div className="bg-action text-white rounded-2xl p-3 shadow-2xl border border-slate-700 flex items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                {totalCartUnits} unit(s) in bill
              </span>
              <span className="text-base font-mono font-black">
                {formatMoney(totalAmount, storeProfile)}
              </span>
            </div>
            <Button variant="brand" size="md" onClick={jumpToCart}>
              <span>View Bill</span>
              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      <PaymentGatewayModal
        isOpen={isGatewayOpen}
        onClose={() => setIsGatewayOpen(false)}
        totalAmount={totalAmount}
        initialMethod={paymentMethod}
        customerName={customerName}
        storeProfile={storeProfile}
        onPaymentSuccess={handlePaymentSuccess}
      />
    </div>
  );
}

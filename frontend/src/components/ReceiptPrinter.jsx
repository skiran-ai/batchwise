import React, { useState } from 'react';
import Button from './ui/Button';
import { formatMoney } from '../utils/currency';
import { Scissors, Printer, CheckCircle2 } from 'lucide-react';

export default function ReceiptPrinter({ invoice, storeProfile, onTearOff }) {
  const [isTorn, setIsTorn] = useState(false);
  const [fallbackDate] = useState(() => new Date().toLocaleString());

  if (!invoice) return null;

  const totalAmt = parseFloat(invoice.total_amount || 0);
  const taxRate = parseFloat(storeProfile?.tax_rate ?? 5);
  const taxAmt =
    invoice.tax_amount !== undefined && invoice.tax_amount !== null
      ? parseFloat(invoice.tax_amount)
      : taxRate > 0
      ? (totalAmt * taxRate) / (100 + taxRate)
      : 0;
  const subtotalAmt = Math.max(0, totalAmt - taxAmt);
  const taxLabel = storeProfile?.tax_label || 'GST';

  const handleTear = () => {
    setIsTorn(true);
    if (onTearOff) {
      setTimeout(onTearOff, 600);
    }
  };

  return (
    <div className="w-full flex flex-col items-center justify-center py-4">
      <div className="w-full max-w-sm h-4 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 rounded-full border border-slate-700/80 shadow-[0_4px_12px_rgba(0,0,0,0.8)] relative z-20 flex items-center justify-center">
        <div className="w-3/4 h-1 bg-black/90 rounded-full shadow-inner" />
      </div>

      <div
        className={`w-full max-w-sm transition-[opacity,transform] duration-500 ease-out origin-top ${
          isTorn
            ? 'opacity-0 -translate-y-8 rotate-3 scale-95 pointer-events-none'
            : 'opacity-100 animate-receipt'
        }`}
      >
        <div className="bg-[#fafaf8] text-ink font-mono p-6 shadow-2xl relative border-x border-border text-xs">
          <div
            aria-hidden="true"
            className="absolute -top-2.5 left-0 right-0 h-3 bg-repeat-x z-10"
            style={{
              backgroundImage:
                "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 10' width='16' height='10'%3E%3Cpolygon points='0,10 8,0 16,10' fill='%23fafaf8'/%3E%3C/svg%3E\")",
              backgroundSize: '16px 10px',
            }}
          />

          <div className="text-center pb-4 border-b border-dashed border-slate-300 space-y-1">
            <h3 className="font-black text-sm tracking-widest uppercase">
              {storeProfile?.store_name || 'Batchwise Pharmacy'}
            </h3>
            <p className="text-[10px] text-ink-muted">
              License: {storeProfile?.drug_license_number || 'DL-2026-PENDING'}
              {storeProfile?.gstin ? ` • TAX ID: ${storeProfile.gstin}` : ''}
            </p>
            {storeProfile?.address && (
              <p className="text-[10px] text-ink-subtle">{storeProfile.address}</p>
            )}
            <div className="pt-1 flex items-center justify-center gap-1.5 text-brand font-bold text-[11px]">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>TAX INVOICE — PAID</span>
            </div>
          </div>

          <div className="py-3 border-b border-dashed border-slate-300 space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-ink-subtle">INVOICE:</span>
              <span className="font-bold">{invoice.invoice_number}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-subtle">DATE:</span>
              <span>
                {invoice.created_at ? new Date(invoice.created_at).toLocaleString() : fallbackDate}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-subtle">CUSTOMER:</span>
              <span className="font-bold">{invoice.customer_name || 'Walk-in'}</span>
            </div>
            {invoice.doctor_name && (
              <div className="flex justify-between text-[10px]">
                <span className="text-ink-subtle">DOCTOR / RX:</span>
                <span className="font-bold">
                  {invoice.doctor_name} ({invoice.prescription_number})
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-ink-subtle">PAYMENT:</span>
              <span className="font-bold text-brand uppercase bg-surface-tint px-1.5 rounded">
                {invoice.payment_method || 'UPI'}
                {invoice.payment_provider &&
                invoice.payment_provider !== invoice.payment_method
                  ? ` (${invoice.payment_provider})`
                  : ''}
              </span>
            </div>
            {(invoice.payment_reference || invoice.transaction_id) && (
              <div className="flex justify-between text-[10px]">
                <span className="text-ink-subtle">GATEWAY REF:</span>
                <span className="font-mono text-ink font-bold">
                  {invoice.payment_reference || invoice.transaction_id}
                </span>
              </div>
            )}
            {parseFloat(invoice.change_returned || 0) > 0 && (
              <div className="flex justify-between text-[10px]">
                <span className="text-ink-subtle">CHANGE RETURNED:</span>
                <span className="font-mono text-warning font-bold">
                  {formatMoney(invoice.change_returned, storeProfile)}
                </span>
              </div>
            )}
          </div>

          <div className="py-3 border-b border-dashed border-slate-300 space-y-2">
            <div className="flex justify-between text-[10px] font-bold text-ink-subtle uppercase tracking-wider">
              <span>Item / Batch</span>
              <span>Qty x Rate</span>
              <span>Amount</span>
            </div>

            {invoice.items?.map((item, idx) => (
              <div key={`${item.batch_number}-${idx}`} className="text-[11px] space-y-0.5">
                <div className="flex justify-between font-bold">
                  <span>{item.product_name}</span>
                  <span>{formatMoney(item.subtotal, storeProfile)}</span>
                </div>
                <div className="flex justify-between text-[10px] text-ink-subtle">
                  <span>Batch: {item.batch_number}</span>
                  <span>
                    {item.quantity} × {formatMoney(item.unit_price || item.sale_rate, storeProfile)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="py-3 border-b border-dashed border-slate-300 space-y-1.5 text-xs">
            <div className="flex justify-between text-ink-muted">
              <span>Taxable Subtotal:</span>
              <span>{formatMoney(subtotalAmt, storeProfile)}</span>
            </div>
            <div className="flex justify-between text-ink-muted">
              <span>
                {taxLabel} ({taxRate}% incl.):
              </span>
              <span>{formatMoney(taxAmt, storeProfile)}</span>
            </div>
            <div className="flex justify-between font-black text-sm pt-1 border-t border-border text-ink">
              <span>TOTAL PAYABLE:</span>
              <span>{formatMoney(totalAmt, storeProfile)}</span>
            </div>
          </div>

          <div className="pt-4 text-center space-y-2">
            <div
              aria-hidden="true"
              className="flex justify-center items-center py-1 bg-surface border border-border rounded"
            >
              <div className="flex items-center gap-[2px] h-9 px-2 overflow-hidden">
                {[4, 2, 6, 1, 3, 5, 2, 4, 1, 6, 3, 2, 5, 1, 4, 2, 6, 3, 1, 5, 4, 2, 3, 6, 1].map((w, i) => (
                  <div key={i} className="bg-black h-full" style={{ width: `${w}px` }} />
                ))}
              </div>
            </div>
            <p className="text-[9px] text-ink-subtle tracking-widest font-mono">
              *{invoice.invoice_number}*
            </p>
            <p className="text-[9px] text-ink-muted italic">
              FEFO Certified • Zero Expired Stock Guaranteed
            </p>
          </div>

          <div
            aria-hidden="true"
            className="absolute -bottom-2.5 left-0 right-0 h-3 bg-repeat-x z-10"
            style={{
              backgroundImage:
                "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 10' width='16' height='10'%3E%3Cpolygon points='0,0 8,10 16,0' fill='%23fafaf8'/%3E%3C/svg%3E\")",
              backgroundSize: '16px 10px',
            }}
          />
        </div>

        <div className="mt-4 flex items-center justify-center gap-3">
          <Button variant="primary" size="md" onClick={handleTear}>
            <Scissors className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            <span>Tear Off Receipt</span>
          </Button>
          <Button variant="brand" size="md" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Print Slip</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

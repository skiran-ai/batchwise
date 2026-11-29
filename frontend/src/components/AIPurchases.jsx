import React, { useState } from 'react';
import api from '../api';
import Button, { INPUT_FIELD_CLASS } from './ui/Button';
import Badge from './ui/Badge';
import Card from './ui/Card';
import EmptyState from './ui/EmptyState';
import { CardListSkeleton } from './ui/Skeleton';
import ScrollReveal from './ui/ScrollReveal';
import { formatMoney } from '../utils/currency';
import { captureException } from '../utils/telemetry';
import { extractApiError } from '../utils/apiError';
import {
  Bot,
  FileText,
  CheckCircle2,
  Sparkles,
  AlertCircle,
  RotateCcw,
  Upload,
  AlertTriangle,
  Save,
  Clock,
} from 'lucide-react';

const SAMPLE_INVOICE = `DISTRIBUTOR: Apollo Pharma Wholesalers Ltd
INVOICE NO: AP-2026-8941
DATE: 2026-11-26

ITEMS:
1. Dolo 650 BATCH DOL-2027-B9 2027-08-31 100 21.00 32.00 30.00
2. Augmentin 625 BATCH AUG-2026-X4 2026-12-30 50 145.00 200.00 185.00
3. Azithral 500 BATCH AZI-2028-M1 2028-04-15 30 95.00 140.00 130.00
`;

const TABLE_INPUT_CLASS =
  'px-2 py-1.5 min-h-[36px] rounded-lg border border-border font-mono text-[11px] bg-surface text-ink focus:border-brand focus-visible:outline-2 focus-visible:outline-brand disabled:bg-transparent disabled:border-transparent';

export default function AIPurchases({ storeProfile, userRole }) {
  const [invoiceText, setInvoiceText] = useState(SAMPLE_INVOICE);
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [draftBill, setDraftBill] = useState(null);
  const [auditWarnings, setAuditWarnings] = useState([]);
  const [savingEdits, setSavingEdits] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [approving, setApproving] = useState(false);
  const [approvedSuccess, setApprovedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const canApprove = userRole === 'ADMIN' || userRole === 'PHARMACIST';

  const handleRunAgent = async () => {
    setLoading(true);
    setErrorMsg('');
    setSaveNotice('');
    setDraftBill(null);
    setAuditWarnings([]);
    setApprovedSuccess(false);

    try {
      let res;
      if (selectedFile) {
        const formData = new FormData();
        formData.append('invoice_text', invoiceText);
        formData.append('bill_image', selectedFile);
        res = await api.post('/ai/draft-purchase-bill/', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } else {
        res = await api.post('/ai/draft-purchase-bill/', { invoice_text: invoiceText });
      }
      setDraftBill(res.data.draft_bill);
      setAuditWarnings(res.data.audit_warnings || []);
    } catch (err) {
      captureException(err, { scope: 'ai_draft_bill' });
      setErrorMsg(extractApiError(err, 'Failed to extract bill with AI.'));
    } finally {
      setLoading(false);
    }
  };

  const handleItemChange = (itemId, field, value) => {
    setSaveNotice('');
    setDraftBill((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId ? { ...item, [field]: value } : item
      ),
    }));
  };

  const handleSaveItemCorrections = async () => {
    if (!draftBill) return;
    setSavingEdits(true);
    setErrorMsg('');
    setSaveNotice('');
    try {
      const res = await api.patch(`/purchases/bills/${draftBill.id}/update-items/`, {
        items: draftBill.items.map((i) => ({
          id: i.id,
          batch_number: i.batch_number,
          expiry_date: i.expiry_date,
          quantity: Number(i.quantity),
          purchase_rate: i.purchase_rate,
          sale_rate: i.sale_rate,
        })),
      });
      setDraftBill(res.data);
      setSaveNotice('Line item corrections saved to draft bill.');
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Could not save corrections.'));
    } finally {
      setSavingEdits(false);
    }
  };

  const handleApproveBill = async () => {
    if (!draftBill) return;
    setApproving(true);
    setErrorMsg('');
    setSaveNotice('');
    try {
      await api.post(`/purchases/bills/${draftBill.id}/approve/`);
      setApprovedSuccess(true);
      setDraftBill({ ...draftBill, status: 'APPROVED' });
    } catch (err) {
      captureException(err, { scope: 'approve_purchase_bill' });
      setErrorMsg(extractApiError(err, 'Failed to approve bill.'));
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6 text-ink font-sans">
      <Card className="p-5 sm:p-6 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-rise">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-full sm:w-36 aspect-[4/3] rounded-2xl overflow-hidden border border-border bg-surface-subtle shrink-0">
            <img
              src="/images/ai-invoice-visual.webp"
              alt="AI invoice batch extraction and margin audit illustration"
              width="800"
              height="597"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-1.5">
            <Badge variant="brand">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Multimodal &amp; Rate-Audit AI Agent</span>
            </Badge>
            <h1 className="text-xl sm:text-2xl font-black text-ink">AI Purchase-Bill Ingestion</h1>
            <p className="text-xs text-ink-muted max-w-xl leading-relaxed">
              Upload an invoice scan or paste bill text. The agent extracts batches, audits price hikes against prior bills, and lets staff verify lines before Pharmacist approval.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Upload + Raw Text */}
        <ScrollReveal variant="up" delay={40} className="lg:col-span-4 space-y-4">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <label
                htmlFor="ai-invoice-textarea"
                className="text-[11px] font-bold text-ink-muted uppercase tracking-widest flex items-center gap-2"
              >
                <FileText className="w-4 h-4 text-brand" aria-hidden="true" />
                <span>Invoice Photo or OCR Text</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setInvoiceText(SAMPLE_INVOICE);
                  setSelectedFile(null);
                }}
                className="text-xs font-bold text-brand hover:underline flex items-center gap-1 min-h-[36px] px-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reset Sample</span>
              </button>
            </div>

            <label
              htmlFor="ai-invoice-file"
              className="flex items-center justify-between gap-2 p-3 min-h-[44px] rounded-xl border border-dashed border-slate-300 bg-surface-subtle hover:border-brand cursor-pointer text-xs transition-colors focus-within:outline-2 focus-within:outline-brand"
            >
              <div className="flex items-center gap-2 text-ink min-w-0">
                <Upload className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                <span className="truncate font-semibold">
                  {selectedFile ? selectedFile.name : 'Attach invoice scan (PNG, JPG, WEBP, PDF)'}
                </span>
              </div>
              <input
                id="ai-invoice-file"
                type="file"
                accept="image/*,.pdf"
                className="sr-only"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
            </label>

            <textarea
              id="ai-invoice-textarea"
              rows={9}
              value={invoiceText}
              onChange={(e) => setInvoiceText(e.target.value)}
              className={`${INPUT_FIELD_CLASS} font-mono leading-relaxed min-h-[180px]`}
              placeholder="Paste raw text or OCR notes here..."
            />

            <Button
              variant="primary"
              size="lg"
              onClick={handleRunAgent}
              disabled={loading || (!invoiceText.trim() && !selectedFile)}
              className="w-full shadow-md"
            >
              <Bot className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>{loading ? 'AI Agent Extracting & Auditing...' : 'Run AI Extraction Agent'}</span>
            </Button>
          </Card>

          {errorMsg && (
            <div
              role="alert"
              className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2 font-medium"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-danger" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {saveNotice && (
            <div
              role="status"
              className="p-3.5 bg-surface-tint border border-emerald-200 text-emerald-900 rounded-xl text-xs flex items-center gap-2 font-semibold"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 text-brand" aria-hidden="true" />
              <span>{saveNotice}</span>
            </div>
          )}
        </ScrollReveal>

        {/* Right: Editable Draft & Approval Gate */}
        <ScrollReveal variant="up" delay={100} className="lg:col-span-8">
          {loading ? (
            <CardListSkeleton rows={3} />
          ) : draftBill ? (
            <Card className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-ink text-lg">
                      Bill #{draftBill.invoice_number}
                    </span>
                    <Badge variant={draftBill.status === 'APPROVED' ? 'brand' : 'warning'}>
                      {draftBill.status === 'APPROVED' ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          <span>APPROVED</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          <span>DRAFT (Editable)</span>
                        </>
                      )}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink-muted mt-1">
                    Supplier: <strong className="text-ink">{draftBill.supplier_name}</strong> • Date:{' '}
                    <span className="font-mono">{draftBill.invoice_date}</span>
                  </p>
                </div>

                <div className="text-right">
                  <span className="text-[10px] font-semibold text-ink-subtle uppercase tracking-widest block">
                    AI Confidence
                  </span>
                  <Badge variant="brand" className="font-mono text-xs px-2.5 py-1 mt-0.5">
                    {((draftBill.ai_confidence || 0.9) * 100).toFixed(0)}%
                  </Badge>
                </div>
              </div>

              {auditWarnings.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-amber-950">
                    <AlertTriangle className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
                    <span>AI Margin &amp; Cost Audit Flags</span>
                  </div>
                  <ul className="list-disc pl-5 text-amber-900 space-y-0.5">
                    {auditWarnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Mobile & Tablet Line Item Cards (< 1024px) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:hidden">
                {draftBill.items?.map((item) => {
                  const isApproved = draftBill.status === 'APPROVED';
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-2xl bg-surface-subtle border border-border space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ink">{item.product_name}</span>
                        <span className="font-mono font-bold text-ink">
                          {formatMoney(item.purchase_rate * item.quantity, storeProfile)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[10px] text-ink-subtle block mb-0.5">Batch #</span>
                          <input
                            type="text"
                            aria-label={`${item.product_name} batch number`}
                            disabled={isApproved}
                            value={item.batch_number}
                            onChange={(e) => handleItemChange(item.id, 'batch_number', e.target.value)}
                            className={`${INPUT_FIELD_CLASS} min-h-[38px] bg-surface font-mono`}
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-ink-subtle block mb-0.5">Expiry</span>
                          <input
                            type="text"
                            aria-label={`${item.product_name} expiry date`}
                            disabled={isApproved}
                            value={item.expiry_date}
                            onChange={(e) => handleItemChange(item.id, 'expiry_date', e.target.value)}
                            className={`${INPUT_FIELD_CLASS} min-h-[38px] bg-surface font-mono`}
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-ink-subtle block mb-0.5">Qty</span>
                          <input
                            type="number"
                            min="1"
                            aria-label={`${item.product_name} quantity`}
                            disabled={isApproved}
                            value={item.quantity}
                            onChange={(e) => handleItemChange(item.id, 'quantity', e.target.value)}
                            className={`${INPUT_FIELD_CLASS} min-h-[38px] bg-surface font-mono`}
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-ink-subtle block mb-0.5">Cost / Sale</span>
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="number"
                              step="0.01"
                              aria-label={`${item.product_name} purchase rate`}
                              disabled={isApproved}
                              value={item.purchase_rate}
                              onChange={(e) => handleItemChange(item.id, 'purchase_rate', e.target.value)}
                              className={`${INPUT_FIELD_CLASS} min-h-[38px] bg-surface font-mono px-2`}
                            />
                            <input
                              type="number"
                              step="0.01"
                              aria-label={`${item.product_name} sale rate`}
                              disabled={isApproved}
                              value={item.sale_rate}
                              onChange={(e) => handleItemChange(item.id, 'sale_rate', e.target.value)}
                              className={`${INPUT_FIELD_CLASS} min-h-[38px] bg-surface font-mono px-2`}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Editable Table (>= 1024px) */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-subtle border-b border-border text-ink-subtle font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-1.5">Medicine</th>
                      <th className="py-2.5 px-1.5">Batch #</th>
                      <th className="py-2.5 px-1.5">Expiry</th>
                      <th className="py-2.5 px-1.5">Qty</th>
                      <th className="py-2.5 px-1.5">Cost</th>
                      <th className="py-2.5 px-1.5">Sale</th>
                      <th className="py-2.5 px-1.5 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border font-medium">
                    {draftBill.items?.map((item) => {
                      const isApproved = draftBill.status === 'APPROVED';
                      return (
                        <tr key={item.id} className="hover:bg-surface-subtle">
                          <td className="py-2 px-1.5 font-bold text-ink">{item.product_name}</td>
                          <td className="py-2 px-1.5">
                            <input
                              type="text"
                              aria-label={`${item.product_name} batch number`}
                              disabled={isApproved}
                              value={item.batch_number}
                              onChange={(e) => handleItemChange(item.id, 'batch_number', e.target.value)}
                              className={`${TABLE_INPUT_CLASS} w-24`}
                            />
                          </td>
                          <td className="py-2 px-1.5">
                            <input
                              type="text"
                              aria-label={`${item.product_name} expiry date`}
                              disabled={isApproved}
                              value={item.expiry_date}
                              onChange={(e) => handleItemChange(item.id, 'expiry_date', e.target.value)}
                              className={`${TABLE_INPUT_CLASS} w-24`}
                            />
                          </td>
                          <td className="py-2 px-1.5">
                            <input
                              type="number"
                              min="1"
                              aria-label={`${item.product_name} quantity`}
                              disabled={isApproved}
                              value={item.quantity}
                              onChange={(e) => handleItemChange(item.id, 'quantity', e.target.value)}
                              className={`${TABLE_INPUT_CLASS} w-14`}
                            />
                          </td>
                          <td className="py-2 px-1.5">
                            <input
                              type="number"
                              step="0.01"
                              aria-label={`${item.product_name} purchase rate`}
                              disabled={isApproved}
                              value={item.purchase_rate}
                              onChange={(e) => handleItemChange(item.id, 'purchase_rate', e.target.value)}
                              className={`${TABLE_INPUT_CLASS} w-[68px]`}
                            />
                          </td>
                          <td className="py-2 px-1.5">
                            <input
                              type="number"
                              step="0.01"
                              aria-label={`${item.product_name} sale rate`}
                              disabled={isApproved}
                              value={item.sale_rate}
                              onChange={(e) => handleItemChange(item.id, 'sale_rate', e.target.value)}
                              className={`${TABLE_INPUT_CLASS} w-[68px]`}
                            />
                          </td>
                          <td className="py-2 px-1.5 font-mono font-bold text-ink whitespace-nowrap text-right">
                            {formatMoney(item.purchase_rate * item.quantity, storeProfile)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="border-t border-border pt-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs text-ink-muted block font-medium">Total Bill Amount</span>
                  <span className="text-2xl font-mono font-black text-ink">
                    {formatMoney(draftBill.total_amount, storeProfile)}
                  </span>
                </div>

                {draftBill.status === 'APPROVED' || approvedSuccess ? (
                  <div
                    role="status"
                    className="flex items-center gap-2 text-emerald-900 font-bold bg-surface-tint px-4 py-2.5 rounded-xl border border-emerald-200 text-xs"
                  >
                    <CheckCircle2 className="w-4 h-4 text-brand" aria-hidden="true" />
                    <span>Stock committed to active batches!</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={handleSaveItemCorrections}
                      disabled={savingEdits}
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{savingEdits ? 'Saving...' : 'Save Line Edits'}</span>
                    </Button>

                    {canApprove ? (
                      <Button
                        variant="primary"
                        size="md"
                        onClick={handleApproveBill}
                        disabled={approving}
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                        <span>{approving ? 'Committing...' : 'Approve & Add to Stock'}</span>
                      </Button>
                    ) : (
                      <Badge variant="warning" className="py-2 px-3 rounded-xl">
                        Draft saved — Pharmacist/Admin approval needed to commit stock
                      </Badge>
                    )}
                  </div>
                )}
              </div>
            </Card>
          ) : (
            <EmptyState
              imageSrc="/images/ai-invoice-visual.webp"
              imageAlt="Optical AI invoice scanning and batch card illustration"
              imageWidth={800}
              imageHeight={597}
              title="No purchase bill drafted yet"
              description='Attach an invoice scan or edit the bill text on the left, then click "Run AI Extraction Agent".'
            />
          )}
        </ScrollReveal>
      </div>
    </div>
  );
}

import React from 'react';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Card from './ui/Card';
import ScrollProgressBar from './ui/ScrollProgressBar';
import ScrollReveal from './ui/ScrollReveal';
import { getAutoHideHeaderClass, useScrollDirection } from '../hooks/useScrollDirection';
import { ArrowLeft, ShieldCheck, FileText, Pill } from 'lucide-react';

export default function LegalPages({ mode = 'privacy', onBack, onSwitchMode }) {
  const isPrivacy = mode === 'privacy';
  const { isHidden: isHeaderHidden, isScrolled: isHeaderScrolled } = useScrollDirection({
    hideAfter: 72,
    showTop: 36,
    deltaThreshold: 10,
    resetKey: mode,
  });

  return (
    <div className="min-h-screen bg-canvas text-ink font-sans flex flex-col">
      <ScrollProgressBar />

      <header
        className={`px-4 sm:px-8 py-3 ${getAutoHideHeaderClass(
          isHeaderHidden,
          isHeaderScrolled
        )}`}
      >
        <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <Button variant="secondary" size="md" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Home</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button
              variant={isPrivacy ? 'primary' : 'secondary'}
              size="md"
              onClick={() => onSwitchMode('privacy')}
            >
              Privacy Policy
            </Button>
            <Button
              variant={!isPrivacy ? 'primary' : 'secondary'}
              size="md"
              onClick={() => onSwitchMode('terms')}
            >
              Terms of Service
            </Button>
          </div>
        </div>
      </header>

      <div className="flex-1 py-8 sm:py-10 px-4 sm:px-8">
        <div className="max-w-3xl mx-auto space-y-6">
          <ScrollReveal variant="up">
            <Card
              as="article"
              className="rounded-3xl p-6 sm:p-10 space-y-6 text-xs sm:text-sm text-ink-muted leading-relaxed"
            >
          <div className="border-b border-border pb-5 space-y-2">
            <Badge variant="brand">
              {isPrivacy ? (
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isPrivacy ? 'Batchwise Privacy Policy' : 'Batchwise Terms of Service'}</span>
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-black text-ink">
              {isPrivacy ? 'How Batchwise Handles Pharmacy & User Data' : 'Terms Governing Use of Batchwise ERP'}
            </h1>
            <p className="text-xs text-ink-subtle">Effective Date: November 28, 2026</p>
          </div>

          {isPrivacy ? (
            <>
              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">1. Data Collected by Batchwise</h2>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong className="text-ink">Pharmacy Workspace &amp; Settlement Profile:</strong> Store name, Drug License number, GSTIN/Tax ID, address, phone number, currency/tax settings, and store-owned Merchant UPI VPA.
                  </li>
                  <li>
                    <strong className="text-ink">Staff &amp; Account Credentials:</strong> Username, verified work email, assigned role (Admin, Pharmacist, Counter Staff, Inventory Staff), optional phone number, and securely hashed passwords.
                  </li>
                  <li>
                    <strong className="text-ink">Inventory &amp; Supplier Invoices:</strong> Drug catalog, batch numbers, expiry dates, purchase/sale rates, stock movement ledgers, and uploaded distributor invoice scans.
                  </li>
                  <li>
                    <strong className="text-ink">Patient &amp; Checkout Records:</strong> Customer name, optional phone number, prescribing doctor name and prescription number when dispensing restricted medicines, payment method/provider, and transaction references.
                  </li>
                  <li>
                    <strong className="text-ink">Security &amp; Optional Diagnostics:</strong> Essential session tokens stored in browser storage, anonymized error monitoring diagnostics when enabled, and optional analytics strictly gated behind your cookie consent choice.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">2. Tenant Isolation &amp; Storage</h2>
                <p>
                  Each pharmacy workspace is strictly isolated in PostgreSQL by tenant scope. Staff members can only view and modify records within their assigned pharmacy workspace according to their role.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">3. AI Invoice Processing</h2>
                <p>
                  When using AI Purchase Ingestion, submitted invoice text or scans are processed either on your local Ollama instance or your configured cloud LLM endpoint strictly to extract batch line items for human verification.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">4. Your Rights &amp; Data Deletion</h2>
                <p>
                  Store Admins can deactivate staff accounts at any time from Store Settings. For full workspace export or deletion requests, contact your workspace administrator or authorized deployment operator.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">1. Software Scope &amp; Clinical Responsibility</h2>
                <p>
                  Batchwise provides software tools for batch-level inventory tracking, FEFO prioritization, AI-assisted purchase bill drafting, and counter billing. A licensed Pharmacist or Store Admin remains solely responsible for verifying dispensed medicines, restricted drug prescriptions, and final purchase bill commits.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">2. Direct Store Payments</h2>
                <p>
                  UPI QR codes generated at the POS encode the Pharmacy Admin&apos;s configured merchant UPI VPA. Customer payments settle directly to the store&apos;s designated bank account; Batchwise does not act as a payment aggregator or hold patient funds. Cashiers must verify receipt on the store&apos;s merchant app or Soundbox before confirming settlement.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">3. Acceptable Use &amp; Fair-Use AI Quotas</h2>
                <p>
                  Accounts are subject to per-workspace API rate limits and daily AI extraction caps to preserve reliability. Attempting to bypass tenant boundaries, scrape data, or share credentials across unauthorized parties is prohibited.
                </p>
              </section>
            </>
          )}

          <div className="pt-4 border-t border-border flex items-center gap-2 text-xs text-ink-muted">
            <Pill className="w-4 h-4 text-brand" aria-hidden="true" />
            <span>Batchwise Precision Pharmacy ERP</span>
          </div>
            </Card>
          </ScrollReveal>
        </div>
      </div>
    </div>
  );
}

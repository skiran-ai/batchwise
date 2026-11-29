import React, { useEffect, useState, lazy, Suspense } from 'react';
import api from '../api';
import MaskedHeading from './MaskedHeading';
import DepthCard from './DepthCard';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Card from './ui/Card';
import ScrollReveal from './ui/ScrollReveal';
import ScrollProgressBar from './ui/ScrollProgressBar';
import ClinicalShaderBackdrop from './ClinicalShaderBackdrop';
import ErrorBoundary from './ErrorBoundary';
import { getAutoHideHeaderClass, useScrollDirection } from '../hooks/useScrollDirection';
import { DEFAULT_SAAS_PLANS, formatInrPrice } from '../utils/subscriptionPlans';

const MedicalHero3DStage = lazy(() => import('./MedicalHero3DStage'));
import {
  Pill,
  ArrowRight,
  ShieldCheck,
  Zap,
  Bot,
  CheckCircle2,
  Sparkles,
  LogIn,
  Lock,
  Clock,
  Users,
  ShoppingBag,
  Layers,
  Stethoscope,
  Building2,
} from 'lucide-react';

const HERO_BATCH_TABS = [
  {
    id: 'fefo',
    label: 'FEFO Allocation',
    icon: Zap,
    rows: [
      {
        name: 'Dolo 650 mg (Paracetamol)',
        batch: 'DOL-26A',
        expiry: '24d left',
        stock: '42 strips',
        state: 'FEFO Next',
        tone: 'warning',
      },
      {
        name: 'Dolo 650 mg (Paracetamol)',
        batch: 'DOL-27C',
        expiry: '295d left',
        stock: '120 strips',
        state: 'Queued',
        tone: 'brand',
      },
      {
        name: 'Dolo 650 mg (Paracetamol)',
        batch: 'DOL-25X',
        expiry: 'Expired',
        stock: '8 strips',
        state: 'DB Locked',
        tone: 'danger',
      },
    ],
  },
  {
    id: 'ai',
    label: 'AI Invoice Audit',
    icon: Bot,
    rows: [
      {
        name: 'Augmentin 625 Duo',
        batch: 'AUG-26X4',
        expiry: '38d left',
        stock: '50 packs',
        state: 'Rate +14.2% Flag',
        tone: 'warning',
      },
      {
        name: 'Azithral 500 Tablet',
        batch: 'AZI-28M1',
        expiry: '485d left',
        stock: '30 packs',
        state: 'Margin Verified',
        tone: 'brand',
      },
      {
        name: 'Pan-D Capsule',
        batch: 'PAN-27K2',
        expiry: '310d left',
        stock: '80 strips',
        state: 'Awaiting Pharmacist',
        tone: 'neutral',
      },
    ],
  },
];

const WORKFLOW_ROLES = [
  {
    role: 'Pharmacy Owner / Admin',
    icon: Building2,
    badge: 'Analytics & Governance',
    summary: 'Real-time store revenue, value-at-risk telemetry, multi-currency tax presets, and team access governance.',
  },
  {
    role: 'Licensed Pharmacist',
    icon: Stethoscope,
    badge: 'Clinical Safety',
    summary: '90-day clinical expiry board, 20% clearance triggers, supplier debit notes, and AI bill commit approval.',
  },
  {
    role: 'Counter Staff (POS)',
    icon: ShoppingBag,
    badge: 'Fast FEFO Billing',
    summary: 'Barcode-fast FEFO dispensing, Schedule H Rx verification, direct store UPI QR / Card / Cash, and print receipts.',
  },
  {
    role: 'Inventory Clerk',
    icon: Layers,
    badge: 'Batch & AI Intake',
    summary: 'Batch ledger filtering, invoice scan OCR drafting, purchase cost variance checks, and stock lifecycle visibility.',
  },
];

const HERO_FALLBACK_MEDIA = (
  <div className="rounded-[28px] sm:rounded-[32px] border border-emerald-200/80 bg-surface p-2 shadow-xl">
    <img
      src="/images/hero-pharmacy.webp"
      alt="Modern sunlit clinical pharmacy dispensary with organized batch shelves"
      width="1280"
      height="714"
      className="w-full h-[260px] sm:h-[380px] object-cover rounded-2xl"
    />
  </div>
);

function handleSpaLink(e, navigateFn) {
  if (!navigateFn || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
    return;
  }
  e.preventDefault();
  navigateFn();
}

export default function LandingPage({ onEnterApp, onNavigateRoute, onManageCookies }) {
  const [previewTab, setPreviewTab] = useState('fefo');
  const [pricingCycle, setPricingCycle] = useState('MONTHLY');
  const [saasPlans, setSaasPlans] = useState(DEFAULT_SAAS_PLANS);
  const activePreview = HERO_BATCH_TABS.find((t) => t.id === previewTab) || HERO_BATCH_TABS[0];

  useEffect(() => {
    let active = true;
    api
      .get('/accounts/subscription/plans/')
      .then((res) => {
        if (active && Array.isArray(res.data?.plans) && res.data.plans.length) {
          setSaasPlans(res.data.plans);
        }
      })
      .catch(() => {
        // Offline/dev fallback keeps DEFAULT_SAAS_PLANS rendered cleanly
      });
    return () => {
      active = false;
    };
  }, []);

  const { isHidden: isHeaderHidden, isScrolled: isHeaderScrolled } = useScrollDirection({
    hideAfter: 72,
    showTop: 36,
    deltaThreshold: 10,
  });

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col font-sans selection:bg-brand selection:text-white">
      <ScrollProgressBar />

      {/* Frosted Sticky Header — hides smoothly on downward scroll */}
      <header
        className={`px-4 sm:px-8 py-3 ${getAutoHideHeaderClass(
          isHeaderHidden,
          isHeaderScrolled
        )}`}
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <a href="#top" className="flex items-center gap-3 rounded-xl py-1">
            <div className="w-9 h-9 rounded-xl bg-brand flex items-center justify-center text-white shadow-sm shrink-0">
              <Pill className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <span className="text-base font-black tracking-tight text-ink block leading-tight">
                Batchwise
              </span>
              <span className="text-[10px] text-brand font-bold tracking-wider uppercase whitespace-nowrap">
                Pharmacy ERP
              </span>
            </div>
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-xs font-semibold text-ink-muted">
            <a href="#features" className="hover:text-brand transition-colors py-2">
              FEFO Engine
            </a>
            <a href="#ai-ingestion" className="hover:text-brand transition-colors py-2">
              AI Bill Parser
            </a>
            <a href="#workflows" className="hover:text-brand transition-colors py-2">
              Role Workflows
            </a>
            <a href="#pricing" className="hover:text-brand transition-colors py-2">
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              href="/login"
              variant="secondary"
              size="md"
              onClick={(e) => handleSpaLink(e, () => onEnterApp())}
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign In</span>
            </Button>
            <Button
              href="/login"
              variant="primary"
              size="md"
              onClick={(e) => handleSpaLink(e, () => onEnterApp())}
            >
              <span>Portal</span>
              <ArrowRight className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* 3D Animated Medical Hero with WebGL Clinical Fluted Glass Backdrop */}
        <section className="relative overflow-hidden bg-canvas pt-5 pb-10 sm:pt-12 sm:pb-16 hero-viewport-height lg:flex lg:items-center px-4 sm:px-8 border-b border-border/80">
          <ClinicalShaderBackdrop />

          {/* Architectural clinical grid lines (subtle background frame) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-6xl border-x border-emerald-900/5 z-[1]"
          />

          <div className="relative z-10 max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-4 sm:space-y-6 text-center lg:text-left animate-rise">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface/90 backdrop-blur-md border border-emerald-200/80 shadow-2xs text-[11px] sm:text-xs font-bold text-ink whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-brand animate-pulse shrink-0" aria-hidden="true" />
                <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Zero Expired Stock • FEFO ERP</span>
                <span className="hidden sm:inline">Clinical FEFO Architecture • Zero Expired Dispensing</span>
              </div>

              <div className="space-y-3 sm:space-y-4">
                <h1
                  className="font-black tracking-[-0.03em] leading-[1.04] text-ink"
                  style={{ fontSize: 'clamp(2rem, 4.5vw, 4.1rem)' }}
                >
                  The Pharmacy ERP That{' '}
                  <MaskedHeading variant="emerald">Knows Every Batch.</MaskedHeading>
                </h1>
                <p className="max-w-xl mx-auto lg:mx-0 text-xs sm:text-base text-ink-muted font-medium leading-relaxed">
                  Batchwise automates First-Expiry-First-Out rotation, row-locked checkout, and pharmacist-approved AI procurement for modern retail pharmacies.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-row items-center justify-center lg:justify-start gap-2.5 sm:gap-3 pt-1">
                <Button
                  href="/login"
                  variant="primary"
                  size="lg"
                  onClick={(e) => handleSpaLink(e, () => onEnterApp())}
                  className="w-full sm:w-auto rounded-full px-4 sm:px-7 shadow-lg group"
                >
                  <span className="sm:hidden">Sign In</span>
                  <span className="hidden sm:inline">Sign In to Workspace</span>
                  <ArrowRight
                    className="w-4 h-4 text-emerald-400 transition-transform duration-150 group-hover:translate-x-0.5 shrink-0"
                    aria-hidden="true"
                  />
                </Button>
                <a
                  href="#live-console"
                  className="w-full sm:w-auto min-h-[48px] px-4 sm:px-7 py-3 bg-surface/90 backdrop-blur-md hover:bg-surface text-ink font-bold rounded-full border border-border shadow-2xs transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] inline-flex items-center justify-center gap-2 text-xs whitespace-nowrap"
                >
                  <span className="sm:hidden">Live Console</span>
                  <span className="hidden sm:inline">Explore Live Console</span>
                </a>
              </div>

              <div className="hidden sm:flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2 pt-2 text-[11px] font-semibold text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                  Row-Locked Checkout
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                  90-Day Expiry Alerts
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                  4-Role Tenant RBAC
                </span>
              </div>
            </div>

            {/* Interactive 3D Clinical Medical Capsule & Helix Stage */}
            <div className="lg:col-span-6 animate-rise">
              <ErrorBoundary fallback={HERO_FALLBACK_MEDIA}>
                <Suspense fallback={HERO_FALLBACK_MEDIA}>
                  <MedicalHero3DStage />
                </Suspense>
              </ErrorBoundary>
            </div>
          </div>
        </section>

        {/* Live Pharmacy Dispensary & Interactive Console Preview */}
        <section
          id="live-console"
          className="scroll-mt-20 py-14 sm:py-18 px-4 sm:px-8 max-w-6xl mx-auto w-full border-b border-border/70"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
            <ScrollReveal variant="left" className="lg:col-span-6">
              <div className="relative rounded-3xl overflow-hidden border border-border shadow-xl shadow-slate-900/10 bg-surface aspect-[16/9]">
                <img
                  src="/images/hero-pharmacy.webp"
                  alt="Modern sunlit clinical pharmacy dispensary with organized batch shelves and barcode scanner"
                  width="1280"
                  height="714"
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/10 to-transparent"
                />
                <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-white">
                  <span className="px-3 py-1 rounded-full bg-slate-950/70 backdrop-blur-md border border-white/20 text-[11px] font-bold">
                    Multi-Store Retail Dispensary Cloud
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-brand text-white text-[10px] font-mono font-bold shadow">
                    FEFO Live
                  </span>
                </div>
              </div>
            </ScrollReveal>

            <ScrollReveal variant="right" delay={100} className="lg:col-span-6">
              <Card className="p-4 sm:p-5 shadow-lg shadow-slate-900/5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-brand block">
                      Live Console Preview
                    </span>
                    <h2 className="text-sm font-black text-ink">Batch Safety &amp; Margin Guard</h2>
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-muted border border-border">
                    {HERO_BATCH_TABS.map((tab) => {
                      const TabIcon = tab.icon;
                      const isActive = previewTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setPreviewTab(tab.id)}
                          aria-pressed={isActive}
                          className={`px-3 py-1.5 min-h-[36px] rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-[background-color,color,box-shadow] duration-150 cursor-pointer ${
                            isActive
                              ? 'bg-surface text-ink shadow-2xs'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          <TabIcon className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  {activePreview.rows.map((row) => (
                    <div
                      key={row.batch}
                      className="p-3 rounded-xl bg-surface-subtle border border-border flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ink truncate">{row.name}</p>
                        <p className="text-[11px] font-mono text-ink-muted mt-0.5">
                          {row.batch} • {row.expiry} • {row.stock}
                        </p>
                      </div>
                      <Badge variant={row.tone} className="shrink-0">
                        {row.state}
                      </Badge>
                    </div>
                  ))}
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted border-t border-border">
                  <span className="font-mono">FEFO order verified at DB commit</span>
                  <span className="font-bold text-brand">INR • USD • GBP • AED • EUR</span>
                </div>
              </Card>
            </ScrollReveal>
          </div>
        </section>

        {/* Visual Feature Bento Showcase */}
        <section id="features" className="scroll-mt-20 py-16 sm:py-20 px-4 sm:px-8 max-w-6xl mx-auto w-full space-y-12">
          <ScrollReveal variant="up" className="text-center space-y-3">
            <Badge variant="brand" className="px-3 py-1 uppercase tracking-widest text-[10px]">
              Why Generic ERPs Fail Pharmacies
            </Badge>
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-ink">
              Built for Batch Precision, Not Just Invoices
            </h2>
            <p className="text-sm text-ink-muted max-w-2xl mx-auto leading-relaxed">
              Retail pharmacies lose ₹1.5L to ₹4.5L annually in dead expired stock. Batchwise eliminates silent leakage with algorithmic FEFO controls.
            </p>
          </ScrollReveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            <ScrollReveal variant="up" delay={0} className="h-full">
              <DepthCard className="h-full flex flex-col justify-between rounded-3xl bg-surface border border-border p-6 gap-4 shadow-sm hover:border-emerald-300">
                <div className="space-y-4">
                  <div className="rounded-2xl overflow-hidden bg-surface-subtle border border-border aspect-[4/3]">
                    <img
                      src="/images/pos-checkout.webp"
                      alt="Barcode scanner verifying pharmacy medicine batch for FEFO checkout"
                      width="800"
                      height="597"
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-surface-tint border border-emerald-200 flex items-center justify-center text-brand shrink-0">
                      <Zap className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <h3 className="text-base font-bold text-ink">Algorithmic FEFO Engine</h3>
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Searching &quot;Dolo 650&quot; prioritizes the earliest expiring batch first. Expired stock is locked out at the database layer before checkout can run.
                  </p>
                </div>
                <div className="pt-1 text-[11px] font-bold text-brand flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Zero Expired Drug Dispensing</span>
                </div>
              </DepthCard>
            </ScrollReveal>

            <ScrollReveal id="ai-ingestion" variant="up" delay={100} className="scroll-mt-24 h-full">
              <DepthCard className="h-full flex flex-col justify-between rounded-3xl bg-surface border border-border p-6 gap-4 shadow-sm hover:border-teal-300">
                <div className="space-y-4">
                  <div className="rounded-2xl overflow-hidden bg-surface-subtle border border-border aspect-[4/3]">
                    <img
                      src="/images/ai-invoice-visual.webp"
                      alt="Optical AI scanning medicine blister strip and supplier purchase invoice cards"
                      width="800"
                      height="597"
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-accent shrink-0">
                      <Bot className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <h3 className="text-base font-bold text-ink">AI Invoice Agent</h3>
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Distributor bills arrive in varied printed layouts. Our agent extracts batch numbers, expiry dates, and cost hikes for pharmacist review before commit.
                  </p>
                </div>
                <div className="pt-1 text-[11px] font-bold text-accent flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Human-in-the-Loop Safe</span>
                </div>
              </DepthCard>
            </ScrollReveal>

            <ScrollReveal id="returns" variant="up" delay={200} className="scroll-mt-24 h-full">
              <DepthCard className="h-full flex flex-col justify-between rounded-3xl bg-surface border border-border p-6 gap-4 shadow-sm hover:border-amber-300">
                <div className="space-y-4">
                  <div className="rounded-2xl overflow-hidden bg-surface-tint border border-emerald-100 aspect-[4/3]">
                    <img
                      src="/images/dashboard-clinical.webp"
                      alt="Organized medicine bottles on shelf with clinical stability metric curve"
                      width="800"
                      height="447"
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-warning shrink-0">
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <h3 className="text-base font-bold text-ink">Proactive Return Triggers</h3>
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    At 90 days before expiry, Batchwise calculates value-at-risk and alerts your pharmacist to issue supplier debit notes or a 20% clearance discount.
                  </p>
                </div>
                <div className="pt-1 text-[11px] font-bold text-warning flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Protects Retail Profitability</span>
                </div>
              </DepthCard>
            </ScrollReveal>
          </div>
        </section>

        {/* Role Workflows Strip */}
        <section id="workflows" className="scroll-mt-20 py-16 px-4 sm:px-8 bg-surface border-y border-border">
          <div className="max-w-6xl mx-auto space-y-10">
            <ScrollReveal variant="up" className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-2">
                <Badge variant="neutral">Multi-Tenant RBAC</Badge>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-ink">
                  Designed Around Real Pharmacy Roles
                </h2>
              </div>
              <p className="text-xs text-ink-muted max-w-md leading-relaxed">
                Each workspace enforces strict tenant isolation and role boundaries between checkout, stock entry, clinical clearance, and store settlement.
              </p>
            </ScrollReveal>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {WORKFLOW_ROLES.map((item, idx) => {
                const RoleIcon = item.icon;
                return (
                  <ScrollReveal key={item.role} variant="up" delay={idx * 80} className="h-full">
                    <Card className="h-full p-5 space-y-3 bg-surface-subtle flex flex-col justify-between">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="w-9 h-9 rounded-xl bg-surface border border-border flex items-center justify-center text-brand shadow-2xs shrink-0">
                            <RoleIcon className="w-4 h-4" aria-hidden="true" />
                          </div>
                          <Badge variant="brand">{item.badge}</Badge>
                        </div>
                        <h3 className="text-sm font-bold text-ink">{item.role}</h3>
                        <p className="text-xs text-ink-muted leading-relaxed">{item.summary}</p>
                      </div>
                    </Card>
                  </ScrollReveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* SaaS Pricing & Direct UPI Licensing */}
        <section id="pricing" className="py-16 px-4 sm:px-8 border-t border-border bg-canvas">
          <div className="max-w-6xl mx-auto space-y-8">
            <ScrollReveal
              variant="up"
              className="flex flex-col md:flex-row md:items-end justify-between gap-4"
            >
              <div className="space-y-2 max-w-2xl">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand">
                  SaaS Licensing &amp; Direct UPI
                </span>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-ink">
                  Predictable Pharmacy Plans. Zero Gateway Cut on Your Counter Sales.
                </h2>
                <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                  Your retail POS bills always settle directly to your store&apos;s own bank UPI. Subscribe to Batchwise workspace tiers directly inside Admin Settings via UPI QR &amp; UTR verification.
                </p>
              </div>

              <div className="inline-flex p-1 rounded-xl bg-surface-muted border border-border self-start md:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setPricingCycle('MONTHLY')}
                  aria-pressed={pricingCycle === 'MONTHLY'}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    pricingCycle === 'MONTHLY'
                      ? 'bg-action text-white shadow-2xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setPricingCycle('ANNUAL')}
                  aria-pressed={pricingCycle === 'ANNUAL'}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    pricingCycle === 'ANNUAL'
                      ? 'bg-brand text-white shadow-2xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Annual • Save 17%
                </button>
              </div>
            </ScrollReveal>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
              {saasPlans.map((plan, idx) => {
                const isFeatured = Boolean(plan.recommended);
                const price = pricingCycle === 'ANNUAL' ? plan.annual_inr : plan.monthly_inr;
                return (
                  <ScrollReveal key={plan.code} variant="up" delay={idx * 80} className="h-full">
                    <Card
                      className={`h-full p-6 flex flex-col justify-between gap-6 ${
                        isFeatured
                          ? 'bg-surface border-brand ring-2 ring-brand/15 shadow-lg'
                          : 'bg-surface-subtle'
                      }`}
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-black text-ink">{plan.name}</h3>
                          <Badge variant={isFeatured ? 'brand' : 'slate'}>{plan.badge}</Badge>
                        </div>
                        <p className="text-xs text-ink-muted leading-relaxed">{plan.tagline}</p>

                        <div className="pt-1 flex items-baseline gap-1.5">
                          <span className="text-3xl font-mono font-black text-ink">
                            {formatInrPrice(price)}
                          </span>
                          <span className="text-xs font-semibold text-ink-muted">
                            /{pricingCycle === 'ANNUAL' ? 'year' : 'month'}
                          </span>
                        </div>

                        <ul className="space-y-2.5 pt-2 border-t border-border text-xs text-ink">
                          {plan.features.map((feat) => (
                            <li key={feat} className="flex items-start gap-2">
                              <CheckCircle2
                                className="w-4 h-4 text-brand shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <Button
                        variant={isFeatured ? 'primary' : 'secondary'}
                        size="md"
                        onClick={() => onEnterApp()}
                        className="w-full"
                      >
                        <span>Start 14-Day Trial</span>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </Button>
                    </Card>
                  </ScrollReveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="py-16 px-4 sm:px-8 max-w-6xl mx-auto">
          <ScrollReveal variant="scale">
            <div className="rounded-3xl bg-action text-white p-8 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-xl">
              <div className="space-y-2 max-w-xl">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Ready for Live Pharmacy Operations
                </span>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                  Launch Your Isolated Pharmacy Workspace
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Configure your store license, currency/tax rules, direct merchant UPI QR settlement, and staff roles in minutes.
                </p>
              </div>
              <Button
                href="/register"
                variant="brand"
                size="lg"
                onClick={(e) =>
                  handleSpaLink(e, onNavigateRoute ? () => onNavigateRoute('/register') : () => onEnterApp())
                }
                className="w-full md:w-auto shrink-0"
              >
                <span>Open Batchwise Portal</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
          </ScrollReveal>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-surface-muted/60 pt-8 pb-56 sm:pb-48 px-4 text-xs text-ink-muted">
        <ScrollReveal variant="up" className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Pill className="w-4 h-4 text-brand" aria-hidden="true" />
            <span className="font-bold text-ink">Batchwise ERP</span>
            <span>— Precision Medicine Operations</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a
              href="/login"
              onClick={(e) => handleSpaLink(e, () => onEnterApp())}
              className="hover:text-ink font-semibold underline py-2 min-h-[44px] inline-flex items-center cursor-pointer"
            >
              Sign In
            </a>
            <a
              href="/register"
              onClick={(e) =>
                handleSpaLink(e, onNavigateRoute ? () => onNavigateRoute('/register') : () => onEnterApp())
              }
              className="hover:text-ink font-semibold underline py-2 min-h-[44px] inline-flex items-center cursor-pointer"
            >
              Create Workspace
            </a>
            {onNavigateRoute && (
              <>
                <a
                  href="/privacy"
                  onClick={(e) => handleSpaLink(e, () => onNavigateRoute('/privacy'))}
                  className="hover:text-ink font-semibold underline py-2 min-h-[44px] inline-flex items-center cursor-pointer"
                >
                  Privacy Policy
                </a>
                <a
                  href="/terms"
                  onClick={(e) => handleSpaLink(e, () => onNavigateRoute('/terms'))}
                  className="hover:text-ink font-semibold underline py-2 min-h-[44px] inline-flex items-center cursor-pointer"
                >
                  Terms of Service
                </a>
              </>
            )}
            {onManageCookies && (
              <button
                type="button"
                onClick={onManageCookies}
                className="hover:text-ink font-semibold underline py-2 min-h-[44px] cursor-pointer"
              >
                Cookie Preferences
              </button>
            )}
          </div>
        </ScrollReveal>
      </footer>
    </div>
  );
}

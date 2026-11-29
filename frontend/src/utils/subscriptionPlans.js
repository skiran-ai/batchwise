export const DEFAULT_SAAS_PLANS = [
  {
    code: 'STARTER',
    name: 'Starter Store',
    tagline: 'Single-counter clinical billing & FEFO inventory',
    monthly_inr: '999.00',
    annual_inr: '9990.00',
    badge: 'Single Counter',
    recommended: false,
    features: [
      'First-Expiry-First-Out (FEFO) Counter POS',
      'Role-based access (Owner, Pharmacist, Cashier)',
      'Store bank-linked UPI QR & thermal receipts',
      'Up to 1,000 tracked batches & expiry alerts',
    ],
  },
  {
    code: 'GROWTH',
    name: 'Growth Multi-Counter',
    tagline: 'Full AI invoice vision extraction & multi-staff control',
    monthly_inr: '2499.00',
    annual_inr: '24990.00',
    badge: 'Most Popular',
    recommended: true,
    features: [
      'Unlimited counters & multi-role staff accounts',
      'AI Supplier Invoice OCR -> Stock batch staging',
      'Restricted Rx compliance logs & GST audit trail',
      'Real-time margin & fast-mover analytics workspace',
    ],
  },
  {
    code: 'ENTERPRISE',
    name: 'Chain & Hospital',
    tagline: 'High-volume hospital dispensaries & multi-branch rollups',
    monthly_inr: '5999.00',
    annual_inr: '59990.00',
    badge: 'High Volume',
    recommended: false,
    features: [
      'Everything in Growth with higher AI daily quota',
      'Custom PostgreSQL reporting & backup onboarding',
      'Priority WhatsApp / phone SLA support',
      'Dedicated staff onboarding & CSV batch migration',
    ],
  },
];

export function formatInrPrice(amount) {
  const num = Number(amount || 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export function getSubscriptionBadgeVariant(status) {
  if (status === 'ACTIVE' || status === 'VERIFIED') return 'success';
  if (status === 'PENDING_VERIFICATION') return 'warning';
  if (status === 'REJECTED' || status === 'EXPIRED') return 'danger';
  return 'brand';
}

export function formatSubscriptionStatusLabel(status) {
  if (status === 'ACTIVE') return 'Active Plan';
  if (status === 'PENDING_VERIFICATION') return 'UTR Verifying';
  if (status === 'EXPIRED') return 'Expired';
  if (status === 'VERIFIED') return 'Verified';
  if (status === 'REJECTED') return 'Rejected';
  return '14-Day Trial';
}

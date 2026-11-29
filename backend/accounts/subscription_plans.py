from decimal import Decimal


SUBSCRIPTION_PLANS = [
    {
        'code': 'STARTER',
        'name': 'Starter Store',
        'tagline': 'Single-counter clinical billing & FEFO inventory',
        'monthly_inr': Decimal('999.00'),
        'annual_inr': Decimal('9990.00'),
        'badge': 'Single Counter',
        'features': [
            'First-Expiry-First-Out (FEFO) Counter POS',
            'Role-based access (Owner, Pharmacist, Cashier)',
            'Store bank-linked UPI QR & thermal receipts',
            'Up to 1,000 tracked batches & expiry alerts',
        ],
    },
    {
        'code': 'GROWTH',
        'name': 'Growth Multi-Counter',
        'tagline': 'Full AI invoice vision extraction & multi-staff control',
        'monthly_inr': Decimal('2499.00'),
        'annual_inr': Decimal('24990.00'),
        'badge': 'Most Popular',
        'recommended': True,
        'features': [
            'Unlimited counters & multi-role staff accounts',
            'AI Supplier Invoice OCR -> Stock batch staging',
            'Restricted Rx compliance logs & GST audit trail',
            'Real-time margin & fast-mover analytics workspace',
        ],
    },
    {
        'code': 'ENTERPRISE',
        'name': 'Chain & Hospital',
        'tagline': 'High-volume hospital dispensaries & multi-branch rollups',
        'monthly_inr': Decimal('5999.00'),
        'annual_inr': Decimal('59990.00'),
        'badge': 'High Volume',
        'features': [
            'Everything in Growth with higher AI daily quota',
            'Custom PostgreSQL reporting & backup onboarding',
            'Priority WhatsApp / phone SLA support',
            'Dedicated staff onboarding & CSV batch migration',
        ],
    },
]

PLAN_MAP = {plan['code']: plan for plan in SUBSCRIPTION_PLANS}


def get_plan_pricing(plan_code: str, billing_cycle: str):
    """Return (plan_dict, Decimal amount_inr, duration_days) from canonical catalog."""
    plan = PLAN_MAP.get(plan_code)
    if not plan:
        raise ValueError(f"Unknown subscription plan: {plan_code}")
    if billing_cycle == 'ANNUAL':
        return plan, plan['annual_inr'], 365
    if billing_cycle == 'MONTHLY':
        return plan, plan['monthly_inr'], 30
    raise ValueError(f"Unknown billing cycle: {billing_cycle}")


def serialize_public_plans():
    """Return JSON-safe plan metadata for API responses."""
    return [
        {
            'code': plan['code'],
            'name': plan['name'],
            'tagline': plan['tagline'],
            'monthly_inr': str(plan['monthly_inr']),
            'annual_inr': str(plan['annual_inr']),
            'badge': plan['badge'],
            'recommended': bool(plan.get('recommended', False)),
            'features': list(plan['features']),
        }
        for plan in SUBSCRIPTION_PLANS
    ]

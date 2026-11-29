import React from 'react';

const BADGE_VARIANTS = {
  brand: 'bg-surface-tint text-emerald-800 border-emerald-200',
  teal: 'bg-teal-50 text-teal-800 border-teal-200',
  warning: 'bg-amber-50 text-amber-900 border-amber-200',
  danger: 'bg-rose-50 text-rose-800 border-rose-200',
  neutral: 'bg-surface-muted text-ink-muted border-border',
  action: 'bg-action text-white border-action',
};

export default function Badge({
  variant = 'brand',
  className = '',
  children,
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold leading-tight whitespace-nowrap shrink-0 ${
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.brand
      } ${className}`}
    >
      {children}
    </span>
  );
}

import React from 'react';
import Card from './Card';

const ICON_TONES = {
  brand: 'bg-surface-tint text-brand border-emerald-200',
  teal: 'bg-teal-50 text-teal-700 border-teal-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  danger: 'bg-rose-50 text-rose-700 border-rose-200',
  neutral: 'bg-surface-muted text-ink-muted border-border',
};

export default function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'brand',
  footer,
  className = '',
}) {
  return (
    <Card interactive className={`h-full flex flex-col justify-between p-5 gap-3 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-ink-muted">{label}</span>
        {Icon && (
          <div
            aria-hidden="true"
            className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
              ICON_TONES[tone] || ICON_TONES.brand
            }`}
          >
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>

      <div>
        <div className="text-2xl font-black tracking-tight text-ink font-mono tabular-nums">
          {value}
        </div>
        {subtext && <div className="mt-1 text-[11px] text-ink-muted">{subtext}</div>}
      </div>

      {footer && <div className="pt-1">{footer}</div>}
    </Card>
  );
}

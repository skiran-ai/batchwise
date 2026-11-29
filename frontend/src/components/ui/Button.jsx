import React from 'react';

const VARIANT_CLASSES = {
  primary: 'bg-action hover:bg-action-hover text-white shadow-sm',
  brand: 'bg-brand hover:bg-brand-hover text-white shadow-sm',
  secondary: 'bg-surface hover:bg-surface-subtle text-ink border border-border shadow-xs',
  warning: 'bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300',
  danger: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200',
  ghost: 'bg-transparent hover:bg-surface-muted text-ink-muted hover:text-ink',
};

const SIZE_CLASSES = {
  sm: 'min-h-[36px] px-3 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'min-h-[44px] px-4 py-2 text-xs rounded-xl gap-1.5',
  lg: 'min-h-[48px] px-6 py-3 text-xs rounded-2xl gap-2',
  icon: 'min-w-[44px] min-h-[44px] p-2 rounded-xl justify-center',
};

export const INPUT_FIELD_CLASS =
  'w-full px-3 py-2.5 min-h-[44px] rounded-xl bg-surface-subtle border border-border text-xs text-ink placeholder-ink-subtle transition-[border-color,background-color,box-shadow] duration-150 focus:border-brand focus:bg-surface focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand';

export default function Button({
  type = 'button',
  href,
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}) {
  const classes = `inline-flex items-center justify-center font-bold whitespace-nowrap cursor-pointer transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
    VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary
  } ${SIZE_CLASSES[size] || SIZE_CLASSES.md} ${className}`;

  if (href) {
    return (
      <a href={href} className={classes} {...props}>
        {children}
      </a>
    );
  }

  return (
    <button type={type} className={classes} {...props}>
      {children}
    </button>
  );
}

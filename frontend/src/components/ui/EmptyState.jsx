import React from 'react';
import Button from './Button';

export default function EmptyState({
  icon: Icon,
  imageSrc,
  imageAlt = '',
  imageWidth = 320,
  imageHeight = 240,
  title,
  description,
  actionLabel,
  onAction,
  className = '',
}) {
  return (
    <div
      className={`bg-surface-subtle border border-dashed border-border rounded-2xl p-6 sm:p-10 text-center space-y-3.5 ${className}`}
    >
      {imageSrc ? (
        <div className="w-40 sm:w-48 mx-auto rounded-2xl overflow-hidden border border-border bg-surface shadow-2xs">
          <img
            src={imageSrc}
            alt={imageAlt}
            width={imageWidth}
            height={imageHeight}
            loading="lazy"
            className="w-full h-auto object-cover"
          />
        </div>
      ) : Icon ? (
        <div
          aria-hidden="true"
          className="w-11 h-11 rounded-2xl bg-surface border border-border text-ink-muted flex items-center justify-center mx-auto shadow-2xs"
        >
          <Icon className="w-5 h-5" />
        </div>
      ) : null}
      <div className="space-y-1">
        <p className="text-sm font-bold text-ink">{title}</p>
        {description && (
          <p className="text-xs text-ink-muted max-w-sm mx-auto leading-relaxed">{description}</p>
        )}
      </div>
      {actionLabel && onAction && (
        <div className="pt-1">
          <Button variant="primary" size="md" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

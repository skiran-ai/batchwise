import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';

/**
 * Generates a crisp UPI / text QR code entirely inside the browser via `qrcode`,
 * avoiding external third-party QR image APIs that could leak UPI IDs or transaction amounts.
 */
export default function LocalQrCode({
  value,
  size = 176,
  alt = 'UPI QR Code',
  className = '',
}) {
  const [qrState, setQrState] = useState({ source: '', dataUrl: '' });

  useEffect(() => {
    if (!value) return undefined;
    let active = true;

    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrState({ source: value, dataUrl: url });
      })
      .catch(() => {
        if (active) setQrState({ source: value, dataUrl: '' });
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  const dataUrl = value && qrState.source === value ? qrState.dataUrl : '';

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center rounded-xl bg-surface-subtle border border-border text-ink-subtle ${className}`}
      >
        <QrCode className="w-8 h-8 animate-pulse" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      width={size}
      height={size}
      className={className}
    />
  );
}

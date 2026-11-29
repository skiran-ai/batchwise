import React from 'react';
import Badge from './ui/Badge';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';

/** Shared expiry-status pill for inventory batch cards and desktop ledger rows. */
export default function BatchStatusBadge({ batch }) {
  if (batch?.is_expired) {
    return (
      <Badge variant="danger">
        <XCircle className="w-3 h-3" aria-hidden="true" />
        Expired
      </Badge>
    );
  }
  const days = batch?.days_until_expiry ?? 0;
  if (days > 0 && days <= 90) {
    return (
      <Badge variant="warning">
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        {days}d left
      </Badge>
    );
  }
  return (
    <Badge variant="brand">
      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
      Safe ({days}d)
    </Badge>
  );
}

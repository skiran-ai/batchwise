import React from 'react';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Card from './ui/Card';
import { Pill, ArrowLeft, SearchX } from 'lucide-react';

export default function NotFoundPage({ onGoHome, onGoLogin }) {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col items-center justify-center p-6 font-sans">
      <Card className="max-w-md w-full rounded-3xl p-8 text-center shadow-xl space-y-5">
        <Badge variant="brand">
          <Pill className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Batchwise ERP</span>
        </Badge>

        <div className="w-14 h-14 rounded-2xl bg-surface-muted text-ink-muted flex items-center justify-center mx-auto border border-border">
          <SearchX className="w-7 h-7" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl font-black tracking-tight text-ink">404 — Page Not Found</h1>
          <p className="text-xs text-ink-muted leading-relaxed">
            The route you requested does not exist or has moved. Return to the home page or sign in to your pharmacy workspace.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
          <Button variant="primary" size="md" onClick={onGoHome}>
            <ArrowLeft className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Back to Home</span>
          </Button>
          <Button variant="secondary" size="md" onClick={onGoLogin}>
            Sign In to Portal
          </Button>
        </div>
      </Card>
    </div>
  );
}

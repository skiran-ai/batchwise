import React from 'react';
import { captureException } from '../utils/telemetry';
import { ShieldAlert, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    captureException(error, { componentStack: info?.componentStack?.slice(0, 200) });
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface border border-border rounded-3xl p-8 text-center shadow-xl space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-danger flex items-center justify-center mx-auto border border-rose-200">
              <ShieldAlert className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-black text-ink">Something went wrong</h1>
            <p className="text-xs text-ink-muted leading-relaxed">
              An unexpected display issue occurred. Your pharmacy database records remain safely stored. Reload to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="px-5 py-3 min-h-[44px] bg-action hover:bg-action-hover text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Return to Home</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

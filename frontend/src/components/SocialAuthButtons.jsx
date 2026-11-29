import React from 'react';

const PROVIDERS = [
  {
    id: 'google',
    label: 'Google',
    ariaPrefix: 'Continue with Google',
    icon: (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
        />
      </svg>
    ),
  },
  {
    id: 'facebook',
    label: 'Facebook',
    ariaPrefix: 'Continue with Facebook',
    icon: (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="#1877F2" />
        <path
          fill="#FFFFFF"
          d="M13.5 19v-6.2h2.1l.3-2.4h-2.4V8.8c0-.7.2-1.2 1.2-1.2h1.3V5.5c-.2 0-1-.1-1.9-.1-1.9 0-3.2 1.1-3.2 3.3v1.7H8.8v2.4h2.1V19h2.6z"
        />
      </svg>
    ),
  },
  {
    id: 'twitter',
    label: 'X',
    ariaPrefix: 'Continue with X (Twitter)',
    icon: (
      <svg className="w-4 h-4 shrink-0 text-ink" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
];

export default function SocialAuthButtons({
  mode = 'login',
  busyProvider = '',
  disabled = false,
  providersStatus = null,
  onSelectProvider,
}) {
  const actionWord = mode === 'register' ? 'Sign up' : 'Sign in';

  return (
    <div className="space-y-3 pt-1">
      <div className="relative flex items-center justify-center">
        <div aria-hidden="true" className="w-full border-t border-border" />
        <span className="bg-surface px-3 text-[11px] font-semibold text-ink-subtle whitespace-nowrap">
          Or {actionWord.toLowerCase()} with
        </span>
        <div aria-hidden="true" className="w-full border-t border-border" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {PROVIDERS.map((provider) => {
          const isBusy = busyProvider === provider.id;
          const providerMeta = providersStatus?.[provider.id];
          const needsSetup = providerMeta && providerMeta.configured === false;
          return (
            <button
              key={provider.id}
              type="button"
              disabled={disabled || Boolean(busyProvider)}
              aria-label={`${actionWord} with ${provider.label}${needsSetup ? ' (Setup required)' : ''}`}
              onClick={() => onSelectProvider(provider.id)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-ink text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer shadow-2xs ${
                needsSetup
                  ? 'border-border/80 bg-surface-subtle hover:bg-surface hover:border-amber-300'
                  : 'border-border bg-surface hover:bg-surface-subtle hover:border-slate-300'
              }`}
            >
              {provider.icon}
              <span>{isBusy ? 'Connecting...' : provider.label}</span>
              {needsSetup && !isBusy && (
                <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                  Setup
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

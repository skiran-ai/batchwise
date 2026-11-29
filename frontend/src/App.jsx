import React, { useState, useEffect, useCallback } from 'react';
import api from './api';
import LandingPage from './components/LandingPage';
import AuthScreen from './components/AuthScreen';
import AdminDashboard from './components/AdminDashboard';
import PharmacistDashboard from './components/PharmacistDashboard';
import BillingPOS from './components/BillingPOS';
import BatchInventory from './components/BatchInventory';
import AIPurchases from './components/AIPurchases';
import LegalPages from './components/LegalPages';
import NotFoundPage from './components/NotFoundPage';
import CookieBanner from './components/CookieBanner';
import Button from './components/ui/Button';
import Card from './components/ui/Card';
import ScrollProgressBar from './components/ui/ScrollProgressBar';
import { getAutoHideHeaderClass, useScrollDirection } from './hooks/useScrollDirection';
import { trackEvent, clearCookieConsent, captureException } from './utils/telemetry';
import {
  Pill,
  LayoutDashboard,
  ShoppingBag,
  Layers,
  Bot,
  LogOut,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';

const KNOWN_PUBLIC_PATHS = new Set([
  '/',
  '/login',
  '/register',
  '/privacy',
  '/terms',
  '/verify-email',
  '/reset-password',
]);

const INDEXABLE_PUBLIC_PATHS = new Set(['/', '/login', '/register', '/privacy', '/terms']);
const PUBLIC_BASE_URL = 'https://batchwise-three.vercel.app';

const ROUTE_ALIASES = {
  '/index.html': '/',
  '/home': '/',
  '/pricing': '/',
  '/signin': '/login',
  '/sign-in': '/login',
  '/portal': '/login',
  '/app': '/login',
  '/signup': '/register',
  '/sign-up': '/register',
};

function normalizePathname(rawPath) {
  const lowered = (rawPath || '/').trim().toLowerCase();
  const trimmed = lowered.length > 1 ? lowered.replace(/\/+$/, '') : lowered;
  return ROUTE_ALIASES[trimmed] || trimmed || '/';
}

const ROUTE_META = {
  '/': {
    title: 'Batchwise — Precision Pharmacy ERP & FEFO POS',
    description:
      'Multi-tenant pharmacy ERP with automated FEFO dispensing, AI supplier invoice audits, and direct bank settlement.',
  },
  '/login': {
    title: 'Sign In & Launch Workspace | Batchwise',
    description: 'Sign in or launch an isolated pharmacy SaaS workspace with strict role governance.',
  },
  '/register': {
    title: 'Create Pharmacy Workspace | Batchwise',
    description: 'Create an isolated multi-tenant pharmacy SaaS workspace with automated FEFO inventory.',
  },
  '/verify-email': {
    title: 'Verify Email | Batchwise',
    description: 'Activate your Batchwise pharmacy workspace account.',
  },
  '/reset-password': {
    title: 'Reset Password | Batchwise',
    description: 'Set a new secure password for your Batchwise workspace.',
  },
  '/privacy': {
    title: 'Privacy Policy | Batchwise Pharmacy ERP',
    description: 'How Batchwise stores and isolates pharmacy, staff, invoice, and prescription records.',
  },
  '/terms': {
    title: 'Terms of Service | Batchwise Pharmacy ERP',
    description: 'Terms governing Batchwise Pharmacy ERP usage, direct store payments, and AI verification.',
  },
  '/404': {
    title: 'Page Not Found | Batchwise',
    description: 'The requested page could not be found on Batchwise.',
  },
};

function syncDocumentHeadMeta(metaKey, meta, isIndexable) {
  const safeTitle = meta.title.slice(0, 60);
  const safeDesc = meta.description.slice(0, 155);
  const canonicalUrl = `${PUBLIC_BASE_URL}${metaKey === '/' ? '/' : metaKey}`;
  const robotsValue = isIndexable
    ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
    : 'noindex, nofollow';

  document.title = safeTitle;
  const headUpdates = [
    ['link[rel="canonical"]', 'href', canonicalUrl],
    ['meta[name="description"]', 'content', safeDesc],
    ['meta[property="og:url"]', 'content', canonicalUrl],
    ['meta[property="og:title"]', 'content', safeTitle],
    ['meta[property="og:description"]', 'content', safeDesc],
    ['meta[name="robots"]', 'content', robotsValue],
    ['meta[name="googlebot"]', 'content', robotsValue],
  ];
  for (const [selector, attr, value] of headUpdates) {
    const el = document.querySelector(selector);
    if (el) {
      el.setAttribute(attr, value);
    }
  }
}

export default function App() {
  const [pathname, setPathname] = useState(() => normalizePathname(window.location.pathname));
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('batchwise_user');
      const token = localStorage.getItem('batchwise_token');
      if (!saved || !token) {
        localStorage.removeItem('batchwise_user');
        localStorage.removeItem('batchwise_token');
        return null;
      }
      const parsed = JSON.parse(saved);
      if (!parsed || !parsed.id || !parsed.role) {
        localStorage.removeItem('batchwise_user');
        localStorage.removeItem('batchwise_token');
        return null;
      }
      return parsed;
    } catch {
      localStorage.removeItem('batchwise_user');
      localStorage.removeItem('batchwise_token');
      return null;
    }
  });

  const [storeProfile, setStoreProfile] = useState(() => user?.pharmacy || null);
  const [activeTab, setActiveTab] = useState(() => {
    if (!user) return 'dashboard';
    if (user.role === 'COUNTER_STAFF') return 'billing';
    if (user.role === 'INVENTORY_STAFF') return 'inventory';
    return 'dashboard';
  });

  const role = user?.role;

  const { isHidden: isHeaderHidden, isScrolled: isHeaderScrolled } = useScrollDirection({
    hideAfter: 72,
    showTop: 36,
    deltaThreshold: 10,
    resetKey: `${pathname}:${activeTab}:${Boolean(user)}`,
  });

  const handleTabChange = useCallback((nextTab) => {
    setActiveTab(nextTab);
    window.scrollTo(0, 0);
  }, []);

  const navigatePath = useCallback((nextPath) => {
    const normalized = normalizePathname(nextPath);
    if (normalizePathname(window.location.pathname) !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setPathname(normalized);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(normalizePathname(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    // Support pasted links to /pricing or /#pricing smoothly across devices
    const rawLower = (window.location.pathname || '/').toLowerCase().replace(/\/+$/, '');
    const targetHash = rawLower === '/pricing' ? 'pricing' : window.location.hash.replace(/^#/, '');
    if (targetHash && !user) {
      const targetEl = document.getElementById(targetHash);
      if (targetEl) {
        targetEl.scrollIntoView();
      }
    }
  }, [pathname, user]);

  useEffect(() => {
    const isUnknown = !user && !KNOWN_PUBLIC_PATHS.has(pathname);
    const metaKey = isUnknown ? '/404' : ROUTE_META[pathname] ? pathname : '/';
    const isIndexable = !user && INDEXABLE_PUBLIC_PATHS.has(metaKey);
    const meta = user
      ? {
          title: `${storeProfile?.store_name || 'Batchwise'} — Workspace`,
          description: ROUTE_META['/'].description,
        }
      : ROUTE_META[metaKey];

    syncDocumentHeadMeta(metaKey, meta, isIndexable);
    trackEvent('page_view', { path: pathname });
  }, [pathname, user, storeProfile?.store_name]);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      setStoreProfile(null);
      navigatePath('/login');
    };
    window.addEventListener('batchwise:unauthorized', onUnauthorized);
    return () => window.removeEventListener('batchwise:unauthorized', onUnauthorized);
  }, [navigatePath]);

  useEffect(() => {
    if (!user) return;
    api
      .get('/accounts/store-profile/')
      .then((res) => setStoreProfile(res.data))
      .catch((err) => captureException(err, { scope: 'store_profile_load' }));
  }, [user]);

  const handleLogin = useCallback(
    (userData, token, isSignup = false) => {
      if (token) {
        localStorage.setItem('batchwise_token', token);
      }
      setUser(userData);
      setStoreProfile(userData.pharmacy || null);
      localStorage.setItem('batchwise_user', JSON.stringify(userData));
      trackEvent(isSignup ? 'workspace_signup' : 'user_login', { role: userData.role });

      if (userData.role === 'COUNTER_STAFF') {
        setActiveTab('billing');
      } else if (userData.role === 'INVENTORY_STAFF') {
        setActiveTab('inventory');
      } else {
        setActiveTab('dashboard');
      }
      navigatePath('/');
    },
    [navigatePath]
  );

  const handleLogout = async () => {
    try {
      await api.post('/accounts/logout/');
    } catch {
      // Safe fallback
    }
    setUser(null);
    setStoreProfile(null);
    localStorage.removeItem('batchwise_user');
    localStorage.removeItem('batchwise_token');
    navigatePath('/');
  };

  if (pathname === '/privacy' || pathname === '/terms') {
    return (
      <>
        <LegalPages
          mode={pathname === '/terms' ? 'terms' : 'privacy'}
          onBack={() => navigatePath('/')}
          onSwitchMode={(nextMode) => navigatePath(nextMode === 'terms' ? '/terms' : '/privacy')}
        />
        <CookieBanner onOpenPrivacy={() => navigatePath('/privacy')} />
      </>
    );
  }

  if (!user) {
    if (
      pathname === '/verify-email' ||
      pathname === '/reset-password' ||
      pathname === '/login' ||
      pathname === '/register'
    ) {
      const modeMap = {
        '/verify-email': 'verify-email',
        '/reset-password': 'reset-password',
        '/register': 'register',
        '/login': 'login',
      };
      return (
        <>
          <AuthScreen
            initialMode={modeMap[pathname] || 'login'}
            onLoginSuccess={handleLogin}
            onBackToHome={() => navigatePath('/')}
          />
          <CookieBanner onOpenPrivacy={() => navigatePath('/privacy')} />
        </>
      );
    }

    if (pathname !== '/') {
      return (
        <>
          <NotFoundPage
            onGoHome={() => navigatePath('/')}
            onGoLogin={() => navigatePath('/login')}
          />
          <CookieBanner onOpenPrivacy={() => navigatePath('/privacy')} />
        </>
      );
    }

    return (
      <>
        <LandingPage
          onEnterApp={() => navigatePath('/login')}
          onNavigateRoute={navigatePath}
          onManageCookies={clearCookieConsent}
        />
        <CookieBanner onOpenPrivacy={() => navigatePath('/privacy')} />
      </>
    );
  }

  const navItems = [
    ...(role === 'ADMIN'
      ? [{ id: 'dashboard', label: 'Overview', icon: LayoutDashboard }]
      : []),
    ...(role === 'PHARMACIST'
      ? [{ id: 'dashboard', label: 'Clinical Board', icon: LayoutDashboard }]
      : []),
    ...(role === 'ADMIN'
      ? [{ id: 'clinical', label: 'Expiry & Returns', icon: Stethoscope }]
      : []),
    ...(role !== 'INVENTORY_STAFF'
      ? [{ id: 'billing', label: 'POS Counter', icon: ShoppingBag }]
      : []),
    ...(role !== 'COUNTER_STAFF'
      ? [{ id: 'inventory', label: 'Batch Ledger', icon: Layers }]
      : []),
    ...(role !== 'COUNTER_STAFF'
      ? [{ id: 'ai-purchases', label: 'AI Purchases', icon: Bot }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col font-sans selection:bg-brand selection:text-white">
      <ScrollProgressBar />
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-action focus:text-white focus:text-xs focus:font-bold"
      >
        Skip to main content
      </a>

      <header
        className={getAutoHideHeaderClass(
          isHeaderHidden,
          isHeaderScrolled,
          'bg-surface/90 border-border shadow-2xs'
        )}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-brand flex items-center justify-center text-white shadow-sm">
              <Pill className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <span className="text-sm font-black tracking-tight text-ink block leading-tight">
                {storeProfile?.store_name || 'Batchwise'}
              </span>
              <span className="text-[10px] text-brand font-bold uppercase tracking-wider">
                {user.role_display || role.replace('_', ' ')}
              </span>
            </div>
          </div>

          <nav
            aria-label="Workspace navigation"
            className="order-3 lg:order-2 w-full lg:w-auto flex items-center gap-1 bg-surface-muted p-1 rounded-xl border border-border overflow-x-auto"
          >
            {navItems.map((item) => {
              const NavIcon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTabChange(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg text-xs font-bold transition-[background-color,color,box-shadow] duration-150 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-surface text-ink shadow-2xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <NavIcon
                    className={`w-3.5 h-3.5 ${isActive ? 'text-brand' : 'text-ink-subtle'}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="order-2 lg:order-3 flex items-center gap-3 shrink-0">
            <div className="text-right hidden sm:block">
              <span className="text-xs font-bold text-ink block">{user.username}</span>
              <span className="text-[10px] font-mono text-brand uppercase tracking-wider font-semibold">
                {storeProfile?.currency_code || 'INR'} • {role}
              </span>
            </div>

            <Button
              variant="secondary"
              size="md"
              onClick={handleLogout}
              aria-label="Sign Out"
              className="hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </div>
      </header>

      <main id="main-workspace" className="flex-1 pb-12">
        {activeTab === 'dashboard' && role === 'ADMIN' && (
          <AdminDashboard
            onNavigate={handleTabChange}
            storeProfile={storeProfile}
            onStoreUpdated={setStoreProfile}
          />
        )}

        {((activeTab === 'dashboard' && role === 'PHARMACIST') ||
          (activeTab === 'clinical' && (role === 'ADMIN' || role === 'PHARMACIST'))) && (
          <PharmacistDashboard onNavigate={handleTabChange} storeProfile={storeProfile} />
        )}

        {activeTab === 'billing' && role !== 'INVENTORY_STAFF' && (
          <BillingPOS storeProfile={storeProfile} />
        )}

        {activeTab === 'inventory' && role !== 'COUNTER_STAFF' && (
          <BatchInventory
            storeProfile={storeProfile}
            userRole={role}
            onNavigatePurchases={() => handleTabChange('ai-purchases')}
          />
        )}

        {activeTab === 'ai-purchases' && role !== 'COUNTER_STAFF' && (
          <AIPurchases storeProfile={storeProfile} userRole={role} />
        )}

        {((activeTab === 'dashboard' && role !== 'ADMIN' && role !== 'PHARMACIST') ||
          (activeTab === 'clinical' && role !== 'ADMIN' && role !== 'PHARMACIST') ||
          (activeTab === 'billing' && role === 'INVENTORY_STAFF') ||
          (activeTab === 'inventory' && role === 'COUNTER_STAFF') ||
          (activeTab === 'ai-purchases' && role === 'COUNTER_STAFF')) && (
          <Card className="max-w-md mx-auto my-16 p-8 border-rose-200 rounded-3xl text-center space-y-3">
            <ShieldAlert className="w-10 h-10 text-danger mx-auto" aria-hidden="true" />
            <h2 className="text-base font-bold text-ink">Access Restricted</h2>
            <p className="text-xs text-ink-muted">
              Your role (<strong className="text-ink">{role}</strong>) does not have authorization to view this section.
            </p>
            <Button
              variant="primary"
              size="md"
              onClick={() =>
                handleTabChange(
                  role === 'COUNTER_STAFF'
                    ? 'billing'
                    : role === 'INVENTORY_STAFF'
                    ? 'inventory'
                    : 'dashboard'
                )
              }
            >
              Return to Authorized Workspace
            </Button>
          </Card>
        )}
      </main>

      <CookieBanner onOpenPrivacy={() => navigatePath('/privacy')} />
    </div>
  );
}

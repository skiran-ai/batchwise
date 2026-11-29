import React, { useState, useMemo, useEffect, useRef } from 'react';
import api from '../api';
import { captureException } from '../utils/telemetry';
import { extractApiError } from '../utils/apiError';
import Button, { INPUT_FIELD_CLASS } from './ui/Button';
import Badge from './ui/Badge';
import SocialAuthButtons from './SocialAuthButtons';
import {
  Pill,
  User,
  Lock,
  Phone,
  Mail,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Eye,
  EyeOff,
  ShieldCheck,
  Building2,
  Globe,
  KeyRound,
  MessageSquare,
  Copy,
  Check,
} from 'lucide-react';

const COUNTRY_OPTIONS = [
  { code: 'IN', dial: '+91', label: 'India (INR ₹ • GST)' },
  { code: 'US', dial: '+1', label: 'United States (USD $ • Sales Tax)' },
  { code: 'GB', dial: '+44', label: 'United Kingdom (GBP £ • VAT)' },
  { code: 'AE', dial: '+971', label: 'United Arab Emirates (AED • VAT)' },
  { code: 'EU', dial: '+49', label: 'European Union (EUR € • VAT)' },
  { code: 'KE', dial: '+254', label: 'Kenya (KES • VAT)' },
];

const PROVIDER_LABELS = {
  google: 'Google',
  facebook: 'Facebook',
  twitter: 'X (Twitter)',
};

const OAUTH_ENV_KEYS = {
  google: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET'],
  facebook: ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'],
  twitter: ['TWITTER_OAUTH_CLIENT_ID', 'TWITTER_OAUTH_CLIENT_SECRET'],
};

function getInitialOAuthError(params) {
  if (!params.oauthError) return '';
  const providerName = PROVIDER_LABELS[params.provider] || 'social provider';
  if (params.oauthError === 'cancelled') {
    return `${providerName} authentication was cancelled before completion.`;
  }
  if (params.oauthError === 'no_account') {
    return `No Batchwise workspace is linked to this ${providerName} account yet. Switch to Create Workspace to sign up with ${providerName}.`;
  }
  if (params.oauthError === 'inactive') {
    return 'This pharmacy account is currently inactive. Contact your store Admin.';
  }
  return `Unable to complete sign-in with ${providerName}. Please try again.`;
}

export default function AuthScreen({ onLoginSuccess, onBackToHome, initialMode = 'login' }) {
  const [urlParams] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      uid: params.get('uid') || '',
      token: params.get('token') || '',
      oauthCode: params.get('oauth_code') || '',
      oauthError: params.get('oauth_error') || '',
      provider: params.get('provider') || '',
    };
  });

  const [mode, setMode] = useState(initialMode);
  const [authMethod, setAuthMethod] = useState('credentials'); // 'credentials' | 'phone'
  const [phoneSubMode, setPhoneSubMode] = useState('auto'); // 'auto' | 'otp' | 'password'
  const [providerStatus, setProviderStatus] = useState(null);
  const [oauthSetupGuide, setOauthSetupGuide] = useState(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const [storeName, setStoreName] = useState('');
  const [countryCode, setCountryCode] = useState('IN');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [busyProvider, setBusyProvider] = useState('');
  const [loading, setLoading] = useState(
    () =>
      Boolean(urlParams.oauthCode) ||
      (initialMode === 'verify-email' && Boolean(urlParams.uid && urlParams.token))
  );
  const [errorMsg, setErrorMsg] = useState(() => getInitialOAuthError(urlParams));
  const [infoMsg, setInfoMsg] = useState('');
  const [needsVerify, setNeedsVerify] = useState(false);
  const [fieldTouched, setFieldTouched] = useState({});
  const verifiedTokenRef = useRef('');
  const redeemedOAuthRef = useRef('');

  const markTouched = (field) => {
    setFieldTouched((prev) => ({ ...prev, [field]: true }));
  };

  useEffect(() => {
    let active = true;
    api
      .get('/accounts/oauth/providers/')
      .then((res) => {
        if (active && res.data) {
          setProviderStatus(res.data);
        }
      })
      .catch(() => {
        // Non-blocking capability probe
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (otpCooldown <= 0) return undefined;
    const timer = setTimeout(() => setOtpCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);

  // Complete email verification link if arriving on /verify-email
  useEffect(() => {
    if (mode !== 'verify-email' || !urlParams.uid || !urlParams.token) return undefined;
    const tokenKey = `${urlParams.uid}:${urlParams.token}`;
    if (verifiedTokenRef.current === tokenKey) return undefined;
    verifiedTokenRef.current = tokenKey;

    let cancelled = false;
    api
      .post('/accounts/verify-email/', { uid: urlParams.uid, token: urlParams.token })
      .then((res) => {
        if (cancelled) return;
        setInfoMsg(res.data.message || 'Email verified!');
        if (res.data.token && res.data.user) {
          setTimeout(() => {
            if (!cancelled) onLoginSuccess(res.data.user, res.data.token, false);
          }, 900);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err.response?.data?.error || 'Verification link is invalid or expired.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, urlParams.uid, urlParams.token, onLoginSuccess]);

  // Exchange single-use OAuth callback code or clean error params
  useEffect(() => {
    if (urlParams.oauthError) {
      window.history.replaceState({}, '', '/login');
      return undefined;
    }
    if (!urlParams.oauthCode) return undefined;
    if (redeemedOAuthRef.current === urlParams.oauthCode) return undefined;
    redeemedOAuthRef.current = urlParams.oauthCode;

    let cancelled = false;
    window.history.replaceState({}, '', '/login');
    api
      .post('/accounts/oauth/exchange/', { code: urlParams.oauthCode })
      .then((res) => {
        if (cancelled) return;
        onLoginSuccess(res.data.user, res.data.token, Boolean(res.data.is_new_workspace));
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err.response?.data?.error || 'OAuth sign-in code expired or invalid.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [urlParams.oauthCode, urlParams.oauthError, onLoginSuccess]);

  const storeNameValid = useMemo(() => storeName.trim().length >= 3, [storeName]);
  const usernameValid = useMemo(
    () => username.trim().length >= 3 && /^[a-zA-Z0-9_]+$/.test(username.trim()),
    [username]
  );
  const emailValid = useMemo(
    () => /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim()),
    [email]
  );

  const passwordCriteria = useMemo(() => {
    const has12Chars = password.length >= 12;
    const hasNumberOrSymbol = /[\d!@#$%^&*(),.?":{}|<>]/.test(password);
    const hasUpperAndLower = /[a-z]/.test(password) && /[A-Z]/.test(password);

    let strength = 0;
    if (password.length >= 6) strength += 1;
    if (has12Chars) strength += 2;
    if (hasNumberOrSymbol) strength += 1;
    if (hasUpperAndLower) strength += 1;

    let strengthLabel = 'Too Short';
    let strengthColor = 'bg-rose-500';
    let strengthTextColor = 'text-rose-700';

    if (password.length === 0) {
      strengthLabel = 'Empty';
      strengthColor = 'bg-slate-200';
      strengthTextColor = 'text-ink-subtle';
    } else if (!has12Chars) {
      strengthLabel = `Weak (${password.length}/12 chars needed)`;
      strengthColor = 'bg-rose-500';
      strengthTextColor = 'text-rose-700';
    } else if (strength >= 4) {
      strengthLabel = 'Strong & Secure';
      strengthColor = 'bg-emerald-600';
      strengthTextColor = 'text-brand';
    } else {
      strengthLabel = 'Good (12+ characters)';
      strengthColor = 'bg-amber-500';
      strengthTextColor = 'text-warning';
    }

    return {
      has12Chars,
      hasNumberOrSymbol,
      hasUpperAndLower,
      strengthLabel,
      strengthColor,
      strengthTextColor,
      isValid: has12Chars,
    };
  }, [password]);

  const passwordsMatch = useMemo(
    () => password.length > 0 && password === confirmPassword,
    [password, confirmPassword]
  );

  const phoneFormatOk = useMemo(() => {
    const digits = phone.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15 && /^[+\d\s().-]+$/.test(phone.trim());
  }, [phone]);

  const optionalPhoneValid = useMemo(() => {
    if (!phone.trim()) return true;
    return phoneFormatOk;
  }, [phone, phoneFormatOk]);

  const otpValid = useMemo(() => /^\d{6}$/.test(otpCode.trim()), [otpCode]);

  const isRegister = mode === 'register';
  const showMethodToggle = mode === 'login' || mode === 'register';
  const isPhoneTab = showMethodToggle && authMethod === 'phone';
  const otpAvailable = Boolean(
    providerStatus?.phone_otp?.sms_configured || providerStatus?.phone_otp?.console_dev
  );
  const effectivePhoneMode =
    phoneSubMode === 'otp'
      ? 'otp'
      : phoneSubMode === 'password'
      ? 'password'
      : otpAvailable
      ? 'otp'
      : 'password';
  const isPhoneOtpFlow = isPhoneTab && effectivePhoneMode === 'otp';
  const isPhonePasswordFlow = isPhoneTab && effectivePhoneMode === 'password';
  const showPasswordFields =
    mode === 'reset-password' ||
    ((mode === 'login' || mode === 'register') && !isPhoneOtpFlow);
  const selectedCountry = COUNTRY_OPTIONS.find((c) => c.code === countryCode) || COUNTRY_OPTIONS[0];

  const isFormValid = useMemo(() => {
    if (mode === 'forgot') return emailValid;
    if (mode === 'reset-password') return passwordCriteria.isValid && passwordsMatch;
    if (isPhoneOtpFlow) {
      if (isRegister && !storeNameValid) return false;
      if (!phoneFormatOk) return false;
      return otpSent ? otpValid : true;
    }
    if (isPhonePasswordFlow) {
      if (!phoneFormatOk) return false;
      if (isRegister) {
        return storeNameValid && passwordCriteria.isValid && passwordsMatch;
      }
      return password.length > 0;
    }
    if (mode === 'login') return username.trim().length > 0 && password.length > 0;
    if (mode === 'register') {
      const hasContact = email.trim().length > 0 || phone.trim().length > 0;
      const emailOk = email.trim() ? emailValid : true;
      return (
        storeNameValid &&
        usernameValid &&
        hasContact &&
        emailOk &&
        passwordCriteria.isValid &&
        passwordsMatch &&
        optionalPhoneValid
      );
    }
    return true;
  }, [
    mode,
    email,
    phone,
    emailValid,
    passwordCriteria.isValid,
    passwordsMatch,
    isPhoneOtpFlow,
    isPhonePasswordFlow,
    isRegister,
    storeNameValid,
    phoneFormatOk,
    otpSent,
    otpValid,
    username,
    password,
    usernameValid,
    optionalPhoneValid,
  ]);

  const resetAuthMessages = () => {
    setErrorMsg('');
    setInfoMsg('');
    setNeedsVerify(false);
    setOauthSetupGuide(null);
  };

  const handleSwitchMode = (nextMode) => {
    setMode(nextMode);
    setOtpSent(false);
    setOtpCode('');
    setFieldTouched({});
    resetAuthMessages();
  };

  const handleSwitchMethod = (nextMethod) => {
    setAuthMethod(nextMethod);
    setOtpSent(false);
    setOtpCode('');
    resetAuthMessages();
  };

  const handleResendVerification = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.post('/accounts/resend-verification/', {
        username: username.trim(),
        email: email.trim(),
      });
      setInfoMsg(res.data.message);
      setNeedsVerify(false);
    } catch {
      setErrorMsg('Unable to resend verification right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async () => {
    resetAuthMessages();
    if (isRegister && !storeNameValid) {
      setErrorMsg('Enter your Pharmacy / Store Name (min 3 characters) first.');
      return;
    }
    if (!phoneFormatOk) {
      setErrorMsg('Enter a valid phone number (7 to 15 digits).');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/accounts/phone/send-otp/', {
        phone_number: phone.trim(),
        purpose: isRegister ? 'register' : 'login',
        country_code: countryCode,
      });
      setOtpSent(true);
      setOtpCooldown(30);
      setInfoMsg(res.data.message);
    } catch (err) {
      captureException(err, { scope: 'auth_phone_send_otp' });
      if (err.response?.data?.code === 'SMS_NOT_CONFIGURED') {
        setPhoneSubMode('password');
        setInfoMsg('Live SMS OTP requires Twilio keys on Render. Switched to Phone Number + Password.');
      } else {
        setErrorMsg(extractApiError(err, 'Could not send phone verification code.'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCallbackUri = async (uri) => {
    if (!uri) return;
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      setCopiedUri(false);
    }
  };

  const handleSocialAuth = async (provider) => {
    resetAuthMessages();
    const meta = providerStatus?.social?.[provider];
    if (meta && meta.configured === false) {
      setOauthSetupGuide({
        provider,
        label: PROVIDER_LABELS[provider] || provider,
        callbackUri: meta.callback_uri,
        envKeys: OAUTH_ENV_KEYS[provider] || [],
      });
      return;
    }

    setBusyProvider(provider);
    try {
      const res = await api.post(`/accounts/oauth/${provider}/start/`, {
        intent: isRegister ? 'register' : 'login',
        store_name: isRegister ? storeName.trim() : '',
        country_code: countryCode,
      });
      if (res.data?.authorization_url) {
        window.location.assign(res.data.authorization_url);
      }
    } catch (err) {
      captureException(err, { scope: `auth_oauth_${provider}` });
      const data = err.response?.data;
      if (data?.code === 'PROVIDER_NOT_CONFIGURED') {
        setOauthSetupGuide({
          provider,
          label: PROVIDER_LABELS[provider] || provider,
          callbackUri: data.callback_uri || meta?.callback_uri || '',
          envKeys: data.required_env || OAUTH_ENV_KEYS[provider] || [],
        });
      } else {
        setErrorMsg(
          extractApiError(
            err,
            `Could not initiate ${PROVIDER_LABELS[provider] || provider} authentication.`
          )
        );
      }
      setBusyProvider('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    resetAuthMessages();

    if (isPhoneOtpFlow) {
      if (!otpSent) {
        await handleSendOtp();
        return;
      }
      if (!otpValid) {
        setErrorMsg('Enter the 6-digit verification code sent to your phone.');
        return;
      }
      setLoading(true);
      try {
        const res = await api.post('/accounts/phone/verify-otp/', {
          phone_number: phone.trim(),
          otp_code: otpCode.trim(),
          purpose: isRegister ? 'register' : 'login',
          store_name: isRegister ? storeName.trim() : '',
          country_code: countryCode,
        });
        onLoginSuccess(res.data.user, res.data.token, Boolean(res.data.is_new_workspace));
      } catch (err) {
        captureException(err, { scope: 'auth_phone_verify_otp' });
        if (err.response?.data?.code === 'SMS_NOT_CONFIGURED') {
          setPhoneSubMode('password');
          setInfoMsg('SMS OTP requires Twilio keys on the server. Switched to Phone Number + Password.');
        } else {
          setErrorMsg(extractApiError(err, 'Unable to verify phone code.'));
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    if (isPhonePasswordFlow) {
      if (!phoneFormatOk) {
        setErrorMsg('Enter a valid phone number (7 to 15 digits).');
        return;
      }
      if (isRegister && (!storeNameValid || !passwordCriteria.has12Chars || !passwordsMatch)) {
        setErrorMsg('Enter your Pharmacy Name and matching 12+ character password.');
        return;
      }
      setLoading(true);
      try {
        if (isRegister) {
          const regRes = await api.post('/accounts/register/', {
            store_name: storeName.trim(),
            country_code: countryCode,
            phone_number: phone.trim(),
            password,
          });
          onLoginSuccess(regRes.data.user || regRes.data, regRes.data.token, true);
        } else {
          const loginRes = await api.post('/accounts/login/', {
            identifier: phone.trim(),
            country_code: countryCode,
            password,
          });
          onLoginSuccess(loginRes.data.user, loginRes.data.token, false);
        }
      } catch (err) {
        captureException(err, { scope: `auth_phone_password_${mode}` });
        setErrorMsg(extractApiError(err, 'Could not authenticate with this phone number and password.'));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'register') {
      const hasContact = email.trim().length > 0 || phone.trim().length > 0;
      const emailOk = email.trim() ? emailValid : true;
      if (
        !storeNameValid ||
        !usernameValid ||
        !hasContact ||
        !emailOk ||
        !passwordCriteria.has12Chars ||
        !passwordsMatch ||
        !optionalPhoneValid
      ) {
        setErrorMsg('Please complete all required fields cleanly before launching your workspace.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const regRes = await api.post('/accounts/register/', {
          store_name: storeName.trim(),
          country_code: countryCode,
          username: username.trim(),
          email: email.trim(),
          password,
          phone_number: phone.trim(),
        });
        if (regRes.data.email_verification_required) {
          setInfoMsg(regRes.data.message);
          setMode('login');
          setPassword('');
          setConfirmPassword('');
        } else {
          onLoginSuccess(regRes.data.user || regRes.data, regRes.data.token, true);
        }
      } else if (mode === 'login') {
        const loginRes = await api.post('/accounts/login/', {
          identifier: username.trim(),
          country_code: countryCode,
          password,
        });
        onLoginSuccess(loginRes.data.user, loginRes.data.token, false);
      } else if (mode === 'forgot') {
        const res = await api.post('/accounts/password-reset/', { email: email.trim() });
        setInfoMsg(res.data.message);
      } else if (mode === 'reset-password') {
        const res = await api.post('/accounts/password-reset-confirm/', {
          uid: urlParams.uid,
          token: urlParams.token,
          new_password: password,
        });
        setInfoMsg(res.data.message);
        setMode('login');
        setPassword('');
        setConfirmPassword('');
      }
    } catch (err) {
      captureException(err, { scope: `auth_${mode}` });
      const data = err.response?.data;
      if (data?.code === 'EMAIL_NOT_VERIFIED') {
        setNeedsVerify(true);
        setErrorMsg(data.error);
      } else {
        setErrorMsg(extractApiError(err, 'Could not complete authentication. Check your credentials or rate limit.'));
      }
    } finally {
      setLoading(false);
    }
  };

  const titleByMode = {
    login: 'Sign In to Batchwise',
    register: 'Create Pharmacy Workspace',
    forgot: 'Reset Your Password',
    'reset-password': 'Set New Password',
    'verify-email': 'Verify Workspace Email',
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-4 sm:p-6 selection:bg-brand selection:text-white">
      <div className="max-w-5xl w-full bg-surface border border-border rounded-3xl shadow-2xl shadow-slate-900/10 overflow-hidden grid grid-cols-1 md:grid-cols-12 md:min-h-[680px]">
        {/* Brand Showcase Column (Tablet & Desktop >= 768px) */}
        <div className="md:col-span-5 relative hidden md:flex flex-col justify-between p-7 lg:p-8 bg-slate-900 overflow-hidden">
          <img
            src="/images/auth-pharmacy.webp"
            alt="Precision glass pharmacy bottles and teal capsules in studio lighting"
            width="896"
            height="1200"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-950/35"
          />

          <div className="relative z-10 flex items-center justify-between text-white">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-brand flex items-center justify-center text-white shadow-md">
                <Pill className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="font-black text-sm tracking-tight text-white">Batchwise</span>
            </div>
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="text-xs text-slate-200 hover:text-white transition-colors font-semibold min-h-[44px] px-2 cursor-pointer"
              >
                ← Home
              </button>
            )}
          </div>

          <div className="relative z-10 space-y-4 text-white">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold backdrop-blur-md">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              <span>Multi-Tenant Global Pharmacy Cloud</span>
            </div>

            {isRegister ? (
              <div className="space-y-2.5">
                <p className="text-sm font-bold text-white leading-snug">
                  Launch an isolated store tenant in under 60 seconds:
                </p>
                <ul className="space-y-1.5 text-xs text-slate-200">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span>Sign up with Google, Facebook, X, Phone OTP, or Email</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span>Multi-currency tax presets &amp; store UPI QR</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span>Separate Admin, Pharmacist, POS &amp; Stock roles</span>
                  </li>
                </ul>
              </div>
            ) : (
              <>
                <p className="text-sm font-medium text-slate-100 leading-relaxed italic">
                  &quot;The difference between an ordinary store and a precision pharmacy is knowing every batch before it leaves the shelf.&quot;
                </p>
                <div className="text-[11px] text-slate-300 space-y-1">
                  <span className="font-bold text-white block">Multi-Provider Workspace Security</span>
                  <p className="text-slate-300 text-[10px]">
                    Supports Username, Phone Number OTP, Google, Facebook, and X OAuth 2.0 PKCE with tenant isolation.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Interactive Auth Column */}
        <div className="md:col-span-7 flex flex-col justify-between bg-surface">
          {/* Mobile Visual Banner (< 768px) */}
          <div className="md:hidden relative h-36 bg-slate-900 overflow-hidden">
            <img
              src="/images/auth-pharmacy.webp"
              alt="Batchwise precision clinical pharmacy showcase"
              width="896"
              height="1200"
              className="w-full h-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-950/35"
            />
            <div className="absolute inset-0 p-4 flex flex-col justify-between text-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-brand flex items-center justify-center text-white shadow">
                    <Pill className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <span className="font-black text-sm">Batchwise</span>
                </div>
                {onBackToHome && (
                  <button
                    type="button"
                    onClick={onBackToHome}
                    className="text-xs font-bold text-slate-100 bg-slate-950/50 backdrop-blur-md rounded-lg px-3 min-h-[36px] border border-white/15 cursor-pointer"
                  >
                    ← Home
                  </button>
                )}
              </div>
              <p className="text-[11px] font-semibold text-emerald-200 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                <span>FEFO Automated Pharmacy Workspace</span>
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-8 lg:p-10 flex-1 flex flex-col justify-center space-y-5">
            <div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h1 className="text-2xl font-black tracking-tight text-ink">
                    {titleByMode[mode] || 'Sign In to Batchwise'}
                  </h1>
                  {mode === 'register' && <Badge variant="brand">New Store</Badge>}
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  {mode === 'register'
                    ? 'Create your store workspace with Email/Phone, Phone OTP, Google, Facebook, or X.'
                    : mode === 'forgot'
                    ? 'Enter your verified work email to receive an expiring password reset link.'
                    : mode === 'reset-password'
                    ? 'Choose a new strong 12+ character password.'
                    : mode === 'verify-email'
                    ? 'Verifying your email activation link...'
                    : 'Sign in with Username, Phone Number, Phone OTP, Google, Facebook, or X.'}
                </p>
              </div>

              {showMethodToggle && (
                <div
                  role="tablist"
                  aria-label="Authentication method"
                  className="grid grid-cols-2 gap-1 p-1 mt-4 rounded-xl bg-surface-muted border border-border"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!isPhoneTab}
                    onClick={() => handleSwitchMethod('credentials')}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-[background-color,color,box-shadow] duration-150 cursor-pointer ${
                      !isPhoneTab
                        ? 'bg-surface text-ink shadow-2xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                    <span>Password / Store</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isPhoneTab}
                    onClick={() => handleSwitchMethod('phone')}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-[background-color,color,box-shadow] duration-150 cursor-pointer ${
                      isPhoneTab
                        ? 'bg-surface text-ink shadow-2xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                    <span>Phone Number</span>
                  </button>
                </div>
              )}

              {oauthSetupGuide && (
                <div
                  role="status"
                  className="p-3.5 my-3 bg-amber-50 border border-amber-200 text-amber-950 rounded-2xl text-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold">
                      {oauthSetupGuide.label} OAuth requires App Keys on the Server
                    </span>
                    <button
                      type="button"
                      onClick={() => setOauthSetupGuide(null)}
                      className="text-[11px] font-bold text-amber-900 hover:underline cursor-pointer shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-900">
                    Add{' '}
                    <span className="font-mono font-bold">
                      {oauthSetupGuide.envKeys.join(' & ')}
                    </span>{' '}
                    in Render Dashboard -&gt; Environment, and register this Authorized Redirect URI in your {oauthSetupGuide.label} Developer App:
                  </p>
                  {oauthSetupGuide.callbackUri && (
                    <div className="flex items-center gap-2 p-2 rounded-xl bg-surface border border-amber-200">
                      <code className="text-[10px] font-mono text-ink truncate flex-1">
                        {oauthSetupGuide.callbackUri}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopyCallbackUri(oauthSetupGuide.callbackUri)}
                        className="px-2.5 py-1 rounded-lg bg-surface-subtle hover:bg-surface-muted border border-border text-ink font-bold text-[10px] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedUri ? (
                          <>
                            <Check className="w-3 h-3 text-brand" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>Copy URI</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {infoMsg && (
                <div
                  role="status"
                  className="p-3 my-3 bg-surface-tint border border-emerald-200 text-emerald-900 rounded-xl text-xs flex items-start gap-2 font-semibold"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-brand mt-0.5" aria-hidden="true" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 my-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs space-y-2 overflow-hidden"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0 text-danger mt-0.5" aria-hidden="true" />
                    <span className="font-medium break-words min-w-0">{errorMsg}</span>
                  </div>
                  {needsVerify && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleResendVerification}
                      className="border-rose-300 text-rose-800"
                    >
                      Resend Verification Email
                    </Button>
                  )}
                  {urlParams.oauthError === 'no_account' && mode === 'login' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleSwitchMode('register')}
                      className="border-rose-300 text-rose-800"
                    >
                      Switch to Create Workspace
                    </Button>
                  )}
                </div>
              )}

              {mode !== 'verify-email' && (
                <form onSubmit={handleSubmit} className="space-y-3 mt-4">
                  {isRegister && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="auth-store-name" className="text-[11px] font-bold text-ink-muted block mb-1">
                          Pharmacy / Store Name <span className="text-danger">*</span>
                        </label>
                        <div className="relative">
                          <Building2
                            className="w-4 h-4 text-ink-subtle absolute left-3 top-3.5 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="auth-store-name"
                            type="text"
                            required
                            value={storeName}
                            onBlur={() => markTouched('storeName')}
                            onChange={(e) => setStoreName(e.target.value)}
                            placeholder="e.g. City Care Pharmacy"
                            className={`${INPUT_FIELD_CLASS} pl-9`}
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="auth-country" className="text-[11px] font-bold text-ink-muted block mb-1">
                          Country &amp; Currency <span className="text-danger">*</span>
                        </label>
                        <div className="relative">
                          <Globe
                            className="w-4 h-4 text-ink-subtle absolute left-3 top-3.5 pointer-events-none"
                            aria-hidden="true"
                          />
                          <select
                            id="auth-country"
                            value={countryCode}
                            onChange={(e) => setCountryCode(e.target.value)}
                            className={`${INPUT_FIELD_CLASS} pl-9 font-semibold`}
                          >
                            {COUNTRY_OPTIONS.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  )}

                  {isPhoneTab ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-subtle border border-border text-[11px]">
                        <span className="font-semibold text-ink-muted">
                          {isPhoneOtpFlow
                            ? otpAvailable
                              ? 'Mode: 6-Digit SMS Verification Code'
                              : 'Mode: SMS Verification (Requires Twilio keys)'
                            : 'Mode: Direct Phone Number + Password'}
                        </span>
                        {otpAvailable && (
                          <button
                            type="button"
                            onClick={() => {
                              setPhoneSubMode(isPhoneOtpFlow ? 'password' : 'otp');
                              setOtpSent(false);
                              setOtpCode('');
                              resetAuthMessages();
                            }}
                            className="font-bold text-brand hover:underline cursor-pointer"
                          >
                            {isPhoneOtpFlow ? 'Use Password Instead' : 'Use SMS OTP Instead'}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {!isRegister && (
                          <div>
                            <label htmlFor="auth-otp-country" className="text-[11px] font-bold text-ink-muted block mb-1">
                              Dial Code
                            </label>
                            <select
                              id="auth-otp-country"
                              value={countryCode}
                              disabled={isPhoneOtpFlow && otpSent}
                              onChange={(e) => setCountryCode(e.target.value)}
                              className={`${INPUT_FIELD_CLASS} font-semibold`}
                            >
                              {COUNTRY_OPTIONS.map((c) => (
                                <option key={c.code} value={c.code}>
                                  {c.code} ({c.dial})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div className={isRegister ? 'sm:col-span-3' : 'sm:col-span-2'}>
                          <div className="flex items-center justify-between mb-1">
                            <label htmlFor="auth-otp-phone" className="text-[11px] font-bold text-ink-muted">
                              Mobile Phone Number <span className="text-danger">*</span>
                            </label>
                            <span className="text-[10px] font-mono text-ink-subtle">
                              Default {selectedCountry.dial}
                            </span>
                          </div>
                          <div className="relative">
                            <Phone
                              className="w-4 h-4 text-ink-subtle absolute left-3 top-3.5 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              id="auth-otp-phone"
                              type="tel"
                              required
                              disabled={isPhoneOtpFlow && otpSent}
                              autoComplete="tel"
                              value={phone}
                              onBlur={() => markTouched('phone')}
                              onChange={(e) => setPhone(e.target.value)}
                              placeholder={`${selectedCountry.dial} 9876543210`}
                              className={`${INPUT_FIELD_CLASS} pl-9 disabled:opacity-65`}
                            />
                          </div>
                        </div>
                      </div>

                      {isPhoneOtpFlow && otpSent && (
                        <div className="p-3.5 rounded-2xl bg-surface-subtle border border-border space-y-2.5 animate-rise">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="auth-otp-code"
                              className="text-[11px] font-bold text-ink flex items-center gap-1.5"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                              <span>6-Digit Verification Code *</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setOtpSent(false);
                                setOtpCode('');
                                setErrorMsg('');
                              }}
                              className="text-[11px] font-bold text-brand hover:underline cursor-pointer"
                            >
                              Change number
                            </button>
                          </div>

                          <input
                            id="auth-otp-code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            required
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="123456"
                            className={`${INPUT_FIELD_CLASS} text-center font-mono text-base font-black tracking-[0.4em]`}
                          />

                          <div className="flex items-center justify-between text-[11px] text-ink-muted">
                            <span>Expires in 10 minutes</span>
                            <button
                              type="button"
                              disabled={otpCooldown > 0 || loading}
                              onClick={handleSendOtp}
                              className="font-bold text-brand hover:underline disabled:text-ink-subtle disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                            >
                              {otpCooldown > 0 ? `Resend in ${otpCooldown}s` : 'Resend code'}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {(mode === 'login' || mode === 'register') && (
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label htmlFor="auth-username" className="text-[11px] font-bold text-ink-muted">
                              {mode === 'login' ? 'Username, Email, or Phone Number' : 'Username'}{' '}
                              <span className="text-danger">*</span>
                            </label>
                            {isRegister && fieldTouched.username && (
                              <span className={`text-[10px] font-semibold ${usernameValid ? 'text-brand' : 'text-danger'}`}>
                                {usernameValid ? 'Valid username' : 'Min 3 chars (letters, numbers, _)'}
                              </span>
                            )}
                          </div>
                          <div className="relative">
                            <User
                              className="w-4 h-4 text-ink-subtle absolute left-3 top-3.5 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              id="auth-username"
                              type="text"
                              required
                              autoComplete="username"
                              value={username}
                              onBlur={() => markTouched('username')}
                              onChange={(e) => setUsername(e.target.value)}
                              placeholder={
                                isRegister
                                  ? 'e.g. pharmacy_owner'
                                  : 'Username, work email, or +91 9876543210'
                              }
                              className={`${INPUT_FIELD_CLASS} pl-9 pr-9`}
                            />
                            {isRegister && fieldTouched.username && (
                              <div aria-hidden="true" className="absolute right-3 top-3.5">
                                {usernameValid ? (
                                  <CheckCircle2 className="w-4 h-4 text-brand" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-danger" />
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {(isRegister || mode === 'forgot') && (
                        <div className={isRegister ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label htmlFor="auth-email" className="text-[11px] font-bold text-ink-muted">
                                Work Email {(!isRegister || !phone.trim()) && <span className="text-danger">*</span>}
                              </label>
                              {fieldTouched.email && email.trim() && (
                                <span className={`text-[10px] font-semibold ${emailValid ? 'text-brand' : 'text-danger'}`}>
                                  {emailValid ? 'Valid' : 'Invalid email'}
                                </span>
                              )}
                            </div>
                            <div className="relative">
                              <Mail
                                className="w-4 h-4 text-ink-subtle absolute left-3 top-3.5 pointer-events-none"
                                aria-hidden="true"
                              />
                              <input
                                id="auth-email"
                                type="email"
                                required={!isRegister || !phone.trim()}
                                autoComplete="email"
                                value={email}
                                onBlur={() => markTouched('email')}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="owner@pharmacy.com"
                                className={`${INPUT_FIELD_CLASS} pl-9`}
                              />
                            </div>
                          </div>

                          {isRegister && (
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label htmlFor="auth-phone" className="block text-[11px] font-bold text-ink-muted">
                                  Phone Number (Optional)
                                </label>
                                {fieldTouched.phone && phone.trim() && (
                                  <span
                                    className={`text-[10px] font-semibold ${
                                      optionalPhoneValid ? 'text-brand' : 'text-danger'
                                    }`}
                                  >
                                    {optionalPhoneValid ? 'Valid' : '7-15 digits'}
                                  </span>
                                )}
                              </div>
                              <div className="relative">
                                <Phone
                                  className="w-4 h-4 text-ink-subtle absolute left-3 top-3.5 pointer-events-none"
                                  aria-hidden="true"
                                />
                                <input
                                  id="auth-phone"
                                  type="tel"
                                  autoComplete="tel"
                                  value={phone}
                                  onBlur={() => markTouched('phone')}
                                  onChange={(e) => setPhone(e.target.value)}
                                  placeholder={`${selectedCountry.dial} 9876543210`}
                                  className={`${INPUT_FIELD_CLASS} pl-9`}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {showPasswordFields && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="auth-password" className="text-[11px] font-bold text-ink-muted">
                          {mode === 'reset-password' ? 'New Password' : 'Password'}{' '}
                          <span className="text-danger">*</span>
                        </label>
                        {(isRegister || mode === 'reset-password') && (
                          <span className={`text-[10px] font-bold ${passwordCriteria.strengthTextColor}`}>
                            {passwordCriteria.strengthLabel}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-subtle absolute left-3 top-3.5 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete={
                            isRegister || mode === 'reset-password' ? 'new-password' : 'current-password'
                          }
                          value={password}
                          onBlur={() => markTouched('password')}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={isRegister || mode === 'reset-password' ? 'Min 12 characters' : '••••••••'}
                          className={`${INPUT_FIELD_CLASS} pl-9 pr-20 sm:pr-24`}
                        />
                        <div className="absolute right-1.5 top-1 flex items-center gap-1">
                          {(isRegister || mode === 'reset-password') && (
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                                passwordCriteria.has12Chars
                                  ? 'bg-surface-tint text-brand'
                                  : 'bg-surface-muted text-ink-muted'
                              }`}
                            >
                              {password.length}/12
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            onClick={() => setShowPassword(!showPassword)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink transition-colors cursor-pointer"
                          >
                            {showPassword ? (
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      {(isRegister || mode === 'reset-password') && (
                        <div className="mt-2 space-y-1.5 bg-surface-subtle p-2.5 rounded-xl border border-border">
                          <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-[width,background-color] duration-300 ${passwordCriteria.strengthColor}`}
                              style={{ width: `${Math.min(100, (password.length / 12) * 100)}%` }}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-1 text-[10px]">
                            <div
                              className={`flex items-center gap-1 ${
                                passwordCriteria.has12Chars ? 'text-brand font-bold' : 'text-ink-muted'
                              }`}
                            >
                              {passwordCriteria.has12Chars ? (
                                <CheckCircle2 className="w-3 h-3 text-brand" aria-hidden="true" />
                              ) : (
                                <span aria-hidden="true" className="w-3 text-center">
                                  ○
                                </span>
                              )}
                              <span>At least 12 characters</span>
                            </div>
                            <div
                              className={`flex items-center gap-1 ${
                                passwordCriteria.hasNumberOrSymbol ? 'text-brand font-bold' : 'text-ink-muted'
                              }`}
                            >
                              {passwordCriteria.hasNumberOrSymbol ? (
                                <CheckCircle2 className="w-3 h-3 text-brand" aria-hidden="true" />
                              ) : (
                                <span aria-hidden="true" className="w-3 text-center">
                                  ○
                                </span>
                              )}
                              <span>Number or symbol</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {showPasswordFields && (isRegister || mode === 'reset-password') && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="auth-confirm-password" className="text-[11px] font-bold text-ink-muted">
                          Confirm Password <span className="text-danger">*</span>
                        </label>
                        {confirmPassword && (
                          <span className={`text-[10px] font-semibold ${passwordsMatch ? 'text-brand' : 'text-danger'}`}>
                            {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-subtle absolute left-3 top-3.5 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-confirm-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={confirmPassword}
                          onBlur={() => markTouched('confirmPassword')}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          className={`${INPUT_FIELD_CLASS} pl-9 pr-9`}
                        />
                      </div>
                    </div>
                  )}

                  {mode === 'login' && !isPhoneOtpFlow && (
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-2 py-1">
                        <button
                          type="button"
                          role="switch"
                          id="auth-keep-signed-in"
                          aria-checked={keepSignedIn}
                          onClick={() => setKeepSignedIn(!keepSignedIn)}
                          className={`w-9 h-5 rounded-full transition-colors relative flex items-center cursor-pointer ${
                            keepSignedIn ? 'bg-brand' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`w-3.5 h-3.5 bg-white rounded-full transition-transform ml-0.5 shadow-sm ${
                              keepSignedIn ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                        <label
                          htmlFor="auth-keep-signed-in"
                          className="text-[11px] text-ink-muted select-none cursor-pointer"
                        >
                          Keep me signed in
                        </label>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSwitchMode('forgot')}
                        className="text-[11px] font-bold text-brand hover:underline min-h-[44px] px-1 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" aria-hidden="true" />
                        <span>Forgot password?</span>
                      </button>
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    disabled={loading || Boolean(busyProvider) || !isFormValid}
                    className="w-full shadow-lg"
                  >
                    <span>
                      {loading
                        ? 'Processing...'
                        : isPhoneOtpFlow
                        ? otpSent
                          ? isRegister
                            ? 'Verify Code & Create Workspace'
                            : 'Verify Code & Sign In'
                          : 'Send Verification Code (OTP)'
                        : isPhonePasswordFlow
                        ? isRegister
                          ? 'Create Workspace with Phone'
                          : 'Sign In with Phone'
                        : mode === 'register'
                        ? 'Launch Pharmacy Workspace'
                        : mode === 'forgot'
                        ? 'Send Password Reset Link'
                        : mode === 'reset-password'
                        ? 'Update Password'
                        : 'Sign In to Dashboard'}
                    </span>
                    <ArrowRight className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  </Button>
                </form>
              )}

              {showMethodToggle && (
                <SocialAuthButtons
                  mode={mode}
                  busyProvider={busyProvider}
                  disabled={loading}
                  providersStatus={providerStatus?.social}
                  onSelectProvider={handleSocialAuth}
                />
              )}

              <div className="mt-3 text-center">
                {mode === 'login' ? (
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('register')}
                    className="text-xs text-ink-muted hover:text-ink transition-colors min-h-[44px] px-2 cursor-pointer"
                  >
                    New pharmacy owner?{' '}
                    <strong className="text-brand underline">Create Workspace</strong>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('login')}
                    className="text-xs text-ink-muted hover:text-ink transition-colors min-h-[44px] px-2 cursor-pointer"
                  >
                    Back to <strong className="text-brand underline">Sign In</strong>
                  </button>
                )}
              </div>
            </div>

            <div className="border-t border-border pt-4 flex items-center justify-center gap-2 text-[11px] text-ink-muted">
              <ShieldCheck className="w-3.5 h-3.5 text-brand shrink-0" aria-hidden="true" />
              <span>Protected by role-based tenant isolation &amp; multi-provider auth</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

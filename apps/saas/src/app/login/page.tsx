'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogIn,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { signIn, signUp } from '@content-lab/cloud/auth-client';
import { BrandMark, toast } from '@content-lab/ui';
import { dispatchQuotaRefresh, type AuthMeSnapshot } from '@/lib/saas-bus';

function sanitizeNextPath(raw: string | null): string {
  if (!raw) return '/discover';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/discover';
  }
  return trimmed;
}

function formatOAuthError(code: string | null): string | null {
  if (!code) return null;
  const normalized = code.trim().toLowerCase();
  if (!normalized) return null;
  switch (normalized) {
    case 'access_denied':
      return 'Google sign-in was cancelled. You can try again or use email below.';
    case 'account_not_linked':
      return 'An account with this email already exists. Please sign in with your email and password.';
    case 'state_mismatch':
    case 'invalid_code':
    case 'unable_to_get_user_info':
      return 'Your Google sign-in session expired or could not be verified. Please try again.';
    case 'unable_to_create_user':
      return 'We could not finish creating your account with Google. Please try again.';
    default:
      return 'Google sign-in failed. Please try again or sign in with email.';
  }
}

function LoginPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get('next'));
  const oauthError = formatOAuthError(searchParams.get('error'));

  const [mode, setMode] = useState<'signin' | 'signup'>(
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin',
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(oauthError);
  const [authInfo, setAuthInfo] = useState<AuthMeSnapshot | null>(null);

  useEffect(() => {
    if (oauthError) {
      setError(oauthError);
    }
  }, [oauthError]);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthMeSnapshot | null) => {
        if (active && data) {
          setAuthInfo(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter both your email address and password.');
      return;
    }

    if (mode === 'signup' && password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const displayName =
          name.trim() || trimmedEmail.split('@')[0] || 'Creator';
        const res = await signUp.email({
          email: trimmedEmail,
          password,
          name: displayName,
        });
        if (res.error) {
          setError(res.error.message || 'Unable to create your account.');
          setBusy(false);
          return;
        }
        toast.success('Account created. Welcome to Content Lab!');
      } else {
        const res = await signIn.email({
          email: trimmedEmail,
          password,
        });
        if (res.error) {
          setError(res.error.message || 'Invalid email or password.');
          setBusy(false);
          return;
        }
        toast.success('Signed in.');
      }

      dispatchQuotaRefresh();
      router.push(nextPath);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Authentication request failed.',
      );
      setBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    if (authInfo && !authInfo.googleEnabled) {
      setError('Google sign-in is not configured on this server yet.');
      return;
    }
    setError(null);
    setGoogleBusy(true);
    try {
      const errorCallbackURL =
        nextPath === '/discover'
          ? '/login'
          : `/login?next=${encodeURIComponent(nextPath)}`;
      const res = await signIn.social({
        provider: 'google',
        callbackURL: nextPath,
        errorCallbackURL,
      });
      if (res?.error) {
        setError(res.error.message || 'Google sign-in is unavailable right now.');
        setGoogleBusy(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start Google sign-in.',
      );
      setGoogleBusy(false);
    }
  }

  const showGoogleButton = authInfo === null || authInfo.googleEnabled;

  return (
    <div className="mx-auto max-w-md py-4 sm:py-8">
      <div className="rounded-2xl border border-cl-border bg-cl-surface p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <BrandMark size={36} />
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-cl-ink">
              {mode === 'signin'
                ? 'Welcome back'
                : 'Claim your free starter pack'}
            </h1>
            <p className="text-xs text-cl-ink-secondary">
              1 free 9-signal YPP Safety Audit + 3 free research runs
            </p>
          </div>
        </div>

        {authInfo?.authenticated && authInfo.user && (
          <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-cl-success/25 bg-cl-success-soft px-3.5 py-3 text-xs text-cl-success">
            <div className="flex min-w-0 items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Signed in as <strong>{authInfo.user.email}</strong>
              </span>
            </div>
            <Link
              href={nextPath}
              className="shrink-0 rounded-xl bg-cl-success px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-95"
            >
              Continue
            </Link>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2 rounded-2xl border border-cl-danger/25 bg-cl-danger-soft px-3.5 py-3 text-xs text-cl-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Prominent 1-Click Google Auth on Top */}
        {showGoogleButton ? (
          <div className="mt-6">
            <button
              type="button"
              disabled={busy || googleBusy}
              onClick={handleGoogleSignIn}
              className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-cl-border-strong bg-cl-surface px-4 text-sm font-semibold text-cl-ink shadow-xs transition-colors hover:bg-cl-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 disabled:opacity-50"
            >
              {googleBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.94-2.92l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.1z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
                  />
                </svg>
              )}
              Continue with Google
            </button>

            <div className="my-5 flex items-center gap-3 text-xs text-cl-ink-muted">
              <div className="h-px flex-1 bg-cl-border" />
              <span>or use email</span>
              <div className="h-px flex-1 bg-cl-border" />
            </div>
          </div>
        ) : (
          <div className="mt-6" />
        )}

        {/* Mode Tabs */}
        <div
          role="tablist"
          aria-label="Email authentication mode"
          className="grid grid-cols-2 rounded-xl border border-cl-border bg-cl-surface-subtle p-1 text-xs font-semibold"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors ${
              mode === 'signin'
                ? 'bg-cl-surface text-cl-ink shadow-xs'
                : 'text-cl-ink-secondary hover:text-cl-ink'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors ${
              mode === 'signup'
                ? 'bg-cl-surface text-cl-ink shadow-xs'
                : 'text-cl-ink-secondary hover:text-cl-ink'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-xs">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="login-name"
                className="mb-1.5 block font-semibold text-cl-ink"
              >
                Your Name or Channel
              </label>
              <input
                id="login-name"
                name="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera or @alexcreates…"
                className="h-10 w-full rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block font-semibold text-cl-ink"
            >
              Email Address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              required
              spellCheck={false}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@studio.com…"
              className="h-10 w-full rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block font-semibold text-cl-ink"
            >
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              required
              minLength={mode === 'signup' ? 8 : undefined}
              autoComplete={
                mode === 'signup' ? 'new-password' : 'current-password'
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === 'signup' ? 'At least 8 characters…' : 'Enter your password…'
              }
              className="h-10 w-full rounded-xl border border-cl-border-strong bg-cl-surface px-3.5 text-sm text-cl-ink placeholder:text-cl-ink-muted focus:border-cl-accent focus:outline-none focus:ring-2 focus:ring-cl-accent/20"
            />
          </div>

          <button
            type="submit"
            disabled={busy || googleBusy}
            className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-cl-accent px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-cl-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {mode === 'signup' ? 'Creating account…' : 'Signing in…'}
              </>
            ) : mode === 'signup' ? (
              'Create Free Account'
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-cl-border bg-cl-surface-subtle p-3.5 text-[11px] leading-relaxed text-cl-ink-secondary">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cl-success" aria-hidden="true" />
          <span>
            Includes <strong className="text-cl-ink">1 free YPP Safety Audit</strong> and{' '}
            <strong className="text-cl-ink">3 free research runs</strong>. Empty or failed runs are never charged.
          </span>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-cl-border pt-4 text-xs text-cl-ink-muted">
          <Link href="/pricing" className="hover:text-cl-ink">
            Pricing
          </Link>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="hover:text-cl-ink">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-cl-ink">
              Privacy
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-cl-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading sign-in…
        </div>
      }
    >
      <LoginPageInner />
    </Suspense>
  );
}

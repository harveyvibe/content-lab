'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogIn,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { signIn, signUp } from '@/lib/auth-client';
import { dispatchQuotaRefresh } from '@/components/PaywallModal';

interface AuthMeInfo {
  cloudMode: boolean;
  authenticated: boolean;
  googleEnabled?: boolean;
  user: { id: string; email: string; name: string } | null;
}

function sanitizeNextPath(raw: string | null): string {
  if (!raw) return '/console';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/console';
  }
  return trimmed;
}

function LoginPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get('next'));

  const [mode, setMode] = useState<'signin' | 'signup'>(
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin',
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<AuthMeInfo | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthMeInfo | null) => {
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
      setError('Email and password are required.');
      return;
    }

    if (mode === 'signup' && password.length < 8) {
      setError('Password must be at least 8 characters long.');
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
          setError(res.error.message || 'Unable to create account.');
          setBusy(false);
          return;
        }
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
    setError(null);
    setGoogleBusy(true);
    try {
      const res = await signIn.social({
        provider: 'google',
        callbackURL: nextPath,
      });
      if (res?.error) {
        setError(res.error.message || 'Google sign-in failed.');
        setGoogleBusy(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start Google sign-in.',
      );
      setGoogleBusy(false);
    }
  }

  const googleEnabled = Boolean(authInfo?.googleEnabled);

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-3xl border border-[#232329] bg-[#111115] p-6 sm:p-8 shadow-2xl">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/35 bg-indigo-500/10 px-3 py-1 text-[11px] font-semibold text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" />
          Content Lab Cloud Account
        </div>

        <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-50">
          {mode === 'signin' ? 'Sign in to Content Lab' : 'Create your free account'}
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
          Start with <strong className="text-zinc-200">1 free YPP Channel Audit</strong> +{' '}
          <strong className="text-zinc-200">3 free research trials</strong>. No credit card required.
        </p>

        {authInfo?.cloudMode && authInfo.authenticated && authInfo.user && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="truncate">
                Signed in as <strong>{authInfo.user.email}</strong>
              </span>
            </div>
            <Link
              href={nextPath}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
            >
              Continue <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        )}

        {authInfo && !authInfo.cloudMode && (
          <div className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3 text-[11px] text-zinc-400">
            Running in <strong className="text-zinc-200">Open-Source Local Mode</strong> —
            authentication is optional and all local tools run free without login.
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 rounded-2xl border border-zinc-800 bg-zinc-950 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
              mode === 'signin'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
              mode === 'signup'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Create Account
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {googleEnabled && (
          <div className="mt-4">
            <button
              type="button"
              disabled={busy || googleBusy}
              onClick={handleGoogleSignIn}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-800 disabled:opacity-50"
            >
              {googleBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
              )}
              Continue with Google
            </button>

            <div className="my-4 flex items-center gap-3 text-[11px] text-zinc-500">
              <div className="h-px flex-1 bg-zinc-800" />
              <span>or continue with email</span>
              <div className="h-px flex-1 bg-zinc-800" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-xs">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="login-name"
                className="mb-1 block font-medium text-zinc-300"
              >
                Name or Channel Handle
              </label>
              <input
                id="login-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Creator Studio"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="login-email"
              className="mb-1 block font-medium text-zinc-300"
            >
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1 block font-medium text-zinc-300"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              minLength={mode === 'signup' ? 8 : undefined}
              autoComplete={
                mode === 'signup' ? 'new-password' : 'current-password'
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'
              }
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={busy || googleBusy}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {mode === 'signup' ? 'Creating Account...' : 'Signing In...'}
              </>
            ) : mode === 'signup' ? (
              <>
                <UserPlus className="h-4 w-4" />
                Create Free Account
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" />
                Sign In
              </>
            )}
          </button>
        </form>

        <div className="mt-5 rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-3.5 text-[11px] leading-relaxed text-zinc-400">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-300">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Lifetime Free Starter Allowance
          </div>
          <p className="mt-1">
            Every workspace starts with <strong>1 free YPP Audit</strong> and{' '}
            <strong>3 free research trials</strong> (lifetime, never resets daily;
            capped at 2 free-trial accounts per IP). Misses &amp; errors are never charged.
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-zinc-800/80 pt-4 text-[11px] text-zinc-500">
          <Link href="/pricing" className="hover:text-zinc-300">
            Pricing
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/terms" className="hover:text-zinc-300">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-zinc-300">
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
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading sign-in...
        </div>
      }
    >
      <LoginPageInner />
    </Suspense>
  );
}

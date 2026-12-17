import Link from 'next/link';
import { Lock } from 'lucide-react';

export const dynamic = 'force-static';

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6 sm:p-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
          <Lock className="h-3.5 w-3.5" />
          Privacy &amp; Security Policy
        </div>
        <h1 className="mt-3 text-2xl font-bold text-zinc-50 sm:text-3xl">
          Content Lab Privacy Policy
        </h1>
        <p className="mt-1.5 text-xs text-zinc-400">
          Effective Date: December 17, 2026
        </p>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-zinc-300">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              1. Account &amp; Workspace Data
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              When you register or sign in to Content Lab Cloud via Email &amp;
              Password or Google OAuth (powered by Better Auth), we store your
              account identifier, email address, display name, and session
              metadata. All workspace assets—Saved Outliers, Watchlist
              Channels, Portfolio Monitors, AI Analyses, Audit Runs, API key
              hashes, and credit ledger records—are strictly isolated by{' '}
              <code className="text-zinc-200">workspace_id</code>.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              2. AES-256-GCM BYOK Vault Encryption
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              Third-party API keys stored in the Console BYOK Vault (OpenAI,
              Google Gemini, Anthropic, OpenRouter, YouTube Data API v3, or
              Custom endpoints) are encrypted server-side using{' '}
              <strong>AES-256-GCM</strong> before persistence. Master key
              material is supplied strictly via environment secret configuration
              and encrypted secrets are never returned in plaintext after being
              saved—only masked previews are displayed in the UI.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              3. Salted IP-Hash Anti-Abuse &amp; Rate Limiting
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              To enforce per-minute API rate limits and prevent free-trial
              account farming (capped at 2 free-trial grants per IP), incoming
              client IP addresses are transformed into a one-way cryptographic
              SHA-256 digest combined with a server-side salt (
              <code className="text-zinc-200">hashClientIp</code>). Only the
              irreversible IP hash is stored in anti-abuse trial claim records
              and rate-limit windows.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              4. Shared Public Reports &amp; Draft Thumbnails
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              Audit reports remain private to your workspace unless you
              explicitly click <strong>Share Public Report</strong>, which
              publishes a snapshot of that server-computed audit at a unique{' '}
              <code className="text-zinc-200">/audit/[slug]</code> URL. Draft
              thumbnails uploaded in Pre-Publish Flight Check are resized in
              your browser before transmission and used solely for similarity
              scoring against recent channel thumbnails.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              5. Subprocessors &amp; External Service Providers
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              Content Lab Cloud uses Turso (LibSQL) for database persistence,
              Polar.sh for payment checkout and webhook processing, Upstash
              Redis (when configured) for rate limiting, and Google OAuth when
              selected for sign-in. AI Studio completions are transmitted to the
              AI provider configured for your workspace.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              6. Your Controls &amp; Data Deletion
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              You may revoke API keys, delete encrypted BYOK Vault entries, or
              remove saved outliers, watchlist channels, and portfolio channels
              directly inside the web application at any time. To request full
              account deletion, contact the site operator or revoke active
              credentials from the Console.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-zinc-800 pt-4 text-xs text-zinc-400">
          <Link href="/pricing" className="text-indigo-400 hover:text-indigo-300">
            Pricing
          </Link>
          <Link href="/terms" className="text-indigo-400 hover:text-indigo-300">
            Terms of Service
          </Link>
          <Link href="/console" className="text-indigo-400 hover:text-indigo-300">
            API &amp; Credit Console
          </Link>
        </div>
      </section>
    </div>
  );
}

import Link from 'next/link';
import { Lock } from 'lucide-react';

export const dynamic = 'force-static';

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <article
        className="rounded-3xl border border-cl-border bg-cl-surface p-6 sm:p-10"
        style={{ boxShadow: 'var(--cl-card-shadow)' }}
      >
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Privacy &amp; Security Policy
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
          Content Lab Privacy Policy
        </h1>
        <p className="mt-1.5 text-xs text-cl-ink-muted">
          Effective Date: December 17, 2026
        </p>

        <div className="mt-7 space-y-6 text-sm leading-relaxed text-cl-ink-secondary">
          <section>
            <h2 className="text-base font-bold text-cl-ink">
              1. Account &amp; Workspace Data
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              When you sign in via Google or Email &amp; Password, we store your
              account identifier, email address, display name, and session
              metadata. All workspace data—Saved Videos, Watchlist Channels,
              Portfolio Monitors, AI Analyses, Audit Runs, and credit history—is
              strictly isolated per workspace.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-cl-ink">
              2. Encrypted Optional Provider Keys
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              Any optional third-party API keys saved under Account &rarr;
              Developer API are encrypted server-side using{' '}
              <strong>AES-256-GCM</strong> before storage. Encrypted secrets are
              never returned in plaintext—only masked previews are displayed.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-cl-ink">
              3. Salted IP Hashing for Anti-Abuse
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              To enforce fair rate limits and prevent free-starter account
              farming, client IP addresses are converted into a one-way salted
              SHA-256 hash. Raw IP addresses are not persisted in anti-abuse
              tables.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-cl-ink">
              4. Shared Reports &amp; Draft Thumbnails
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              Channel safety audits remain private to your workspace unless you
              explicitly click <strong>Share Public Report</strong>, which
              publishes a snapshot at a unique public link. Draft thumbnails
              uploaded in Pre-Publish Flight Check are resized in your browser
              and used strictly for visual similarity comparison.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-cl-ink">Creator Desk</h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              With your permission, we store encrypted YouTube credentials and use read-only channel and analytics access to compare reach, retention and public uploads. Running a report may create a daily YouTube Reporting job. Scheduled retrieval is optional. Disconnect in Creator Desk to stop retrieval and remove credentials and reports. We keep up to four reports for up to 28 days, cleaned up on the daily schedule. Private production notes and source references stay until you delete them. They are excluded from shared audits. You can also revoke access in <a className="underline" href="https://myaccount.google.com/permissions">Google permissions</a>.
            </p>
          </section>
          <section>
            <h2 className="text-base font-bold text-cl-ink">
              5. Subprocessors &amp; Your Controls
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              Content Lab relies on Turso for database persistence, Polar.sh for
              billing and subscriptions, Upstash Redis for rate limiting, and
              Google OAuth when chosen for sign-in. You can delete saved items,
              revoke tokens, or remove optional provider keys at any time inside
              your Account settings.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-cl-ink">
              6. Google API Services User Data Policy (Limited Use)
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              Content Lab&apos;s use and transfer to any other app of
              information received from Google APIs will adhere to the{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-cl-accent underline hover:opacity-80"
              >
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements. Specifically, read-only
              YouTube Data API and YouTube Analytics API data obtained when you
              connect your channel is used exclusively to display your channel
              metrics, verified YPP progress, and personalized analytics inside
              your workspace. YouTube Analytics and Google user data are{' '}
              <strong>never</strong> used to develop, train, or improve
              generalized AI/ML models, and are never sold or shared for
              advertising or third-party data brokering.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-cl-ink">
              7. YouTube Data Retention (30-Day Rule) &amp; Account Deletion
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              Public YouTube metadata caches expire via read TTL and can be
              purged with our <code>purgeStaleYouTubeData(28)</code> maintenance
              helper (automated background purging is not yet scheduled).
              Encrypted YouTube OAuth tokens and connected channel reports are
              deleted immediately when you disconnect your channel in Creator
              Desk. If you revoke access in your{' '}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-cl-accent underline hover:opacity-80"
              >
                Google Account permissions
              </a>
              , the connection is marked <code>reconnect_required</code> until
              you disconnect it or delete your account. You can permanently
              delete your Content Lab account (once any active Creator Pro
              subscription period has ended) and all associated workspace data
              at any time from{' '}
              <Link
                href="/account"
                className="font-medium text-cl-accent underline hover:opacity-80"
              >
                Account Settings
              </Link>{' '}
              (Danger Zone) or by emailing{' '}
              <a
                href="mailto:support@contentlab.dev"
                className="font-medium text-cl-accent underline hover:opacity-80"
              >
                support@contentlab.dev
              </a>
              .
            </p>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-5 border-t border-cl-border pt-5 text-xs font-medium text-cl-accent">
          <Link href="/pricing" className="hover:underline">
            Pricing
          </Link>
          <Link href="/terms" className="hover:underline">
            Terms of Service
          </Link>
          <Link href="/account" className="hover:underline">
            Account Settings
          </Link>
        </div>
      </article>
    </div>
  );
}

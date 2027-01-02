import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';

export const dynamic = 'force-static';

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <article
        className="rounded-3xl border border-cl-border bg-cl-surface p-6 sm:p-10"
        style={{ boxShadow: 'var(--cl-card-shadow)' }}
      >
        <div className="inline-flex items-center gap-1.5 rounded-full border border-cl-border bg-cl-surface-subtle px-3 py-1 text-xs font-semibold text-cl-ink-secondary">
          <ShieldCheck className="h-3.5 w-3.5 text-cl-accent" aria-hidden="true" />
          Terms of Service
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-cl-ink sm:text-3xl">
          Content Lab Terms of Service
        </h1>
        <p className="mt-1.5 text-xs text-cl-ink-muted">
          Effective Date: December 17, 2026
        </p>

        <div className="mt-7 space-y-6 text-sm leading-relaxed text-cl-ink-secondary">
          <section>
            <h2 className="text-base font-bold text-cl-ink">
              1. The Content Lab Service
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              These Terms govern your access to the Content Lab Creator platform,
              including Outlier Discovery, Channel Explorer, YPP Safety Checks,
              Pre-Publish Flight Checks, AI Packaging Studio, and optional API
              integrations.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-cl-ink">
              2. YPP Monetization &amp; Heuristic Disclaimer
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              Content Lab&apos;s 9-Signal YPP Safety Audit, Pre-Publish Flight
              Check, Outlier Scores, and AI Packaging Studio produce automated
              empirical heuristics from public channel metadata, thumbnail visual
              similarity, title patterns, cadence variance, and transcripts.
              Content Lab is independent and is not affiliated with or endorsed
              by YouTube or Google LLC. Scores and checklists are informational
              diagnostics and do not guarantee YouTube Partner Program approval
              or continued monetization.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-cl-ink">
              3. Free Starter Allowance
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              Eligible new accounts receive 1 lifetime free YPP Safety Audit and
              3 lifetime free research runs. Starter allowances are granted once
              per account and do not reset daily. To prevent abuse, starter
              grants are limited to at most 2 accounts per hashed network IP.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-cl-ink">
              4. Creator Credits, Subscriptions &amp; Refunds
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              Prepaid Creator Credit packs ($5, $20, $50) and Creator Pro
              ($15/month) subscriptions are processed through Polar.sh as
              Merchant of Record. Prepaid credits do not expire while your
              account remains active. Creator Pro includes a fair-use allowance
              of 50,000 credits per calendar month (UTC) and 5,000 managed AI
              credits per day (UTC). AI tool calls using your own BYOK API key
              are exempt from the daily AI cap; if a Creator Pro fair-use limit
              is reached, available prepaid Creator Credits may be used
              automatically for overage until the UTC reset. Under our{' '}
              <strong>Miss = 0 Credits</strong> policy, empty results or
              platform errors automatically refund your reserved credits,
              fair-use slot, or starter slot. Creator Pro subscriptions renew
              monthly and may be canceled anytime from the Billing portal.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-cl-ink">
              5. Acceptable Use
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed">
              You agree not to abuse rate limits, attempt unauthorized access to
              other workspaces, probe internal networks, or create multiple
              accounts to farm starter allowances.
            </p>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-5 border-t border-cl-border pt-5 text-xs font-medium text-cl-accent">
          <Link href="/pricing" className="hover:underline">
            Pricing
          </Link>
          <Link href="/privacy" className="hover:underline">
            Privacy Policy
          </Link>
          <Link href="/billing" className="hover:underline">
            Plan &amp; Credits
          </Link>
        </div>
      </article>
    </div>
  );
}

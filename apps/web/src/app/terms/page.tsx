import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';

export const dynamic = 'force-static';

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="rounded-3xl border border-[#232329] bg-[#111115] p-6 sm:p-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
          <ShieldAlert className="h-3.5 w-3.5" />
          Terms of Service
        </div>
        <h1 className="mt-3 text-2xl font-bold text-zinc-50 sm:text-3xl">
          Content Lab Terms of Service
        </h1>
        <p className="mt-1.5 text-xs text-zinc-400">
          Effective Date: December 17, 2026
        </p>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-zinc-300">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              1. Hosted Cloud Service &amp; Open-Source License
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              Content Lab is offered in two modes: (a) an open-source self-hosted
              distribution licensed under the GNU Affero General Public License
              v3.0 (AGPL-3.0-only), and (b) the hosted Content Lab Cloud
              platform. These Terms govern your use of the hosted Cloud service,
              including Web UI tools, REST APIs, and Remote MCP endpoints.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              2. YPP Monetization &amp; Heuristic Disclaimer
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              Content Lab&apos;s 9-Signal YPP Demonetization Audit, Pre-Publish
              Flight Check, Outlier Scores, and AI Packaging Studio generate
              automated empirical heuristics based on public channel metadata,
              thumbnail similarity (dHash and color histograms), title overlap,
              duration variance, and transcript patterns. Content Lab is not
              affiliated with, endorsed by, or connected to YouTube or Google
              LLC. Risk scores and recommendations are informational diagnostics
              only and do not guarantee YouTube Partner Program acceptance,
              continued monetization, or revenue performance.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              3. Lifetime Free Trial Policy (No Daily Reset)
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              Eligible new Cloud accounts receive a starter allowance of one (1)
              lifetime free YPP Channel Audit and three (3) lifetime free
              research/pre-publish trials. These allowances are granted once per
              account lifetime and do not reset daily, weekly, or monthly. To
              prevent trial farming, free-trial allocations are limited to at
              most two (2) accounts per hashed client IP address.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              4. Credits, Subscriptions &amp; Refund Policy
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              Paid credit packs ($5, $20, $50) and Creator Pro ($15/month)
              subscriptions are processed through Polar.sh as Merchant of Record.
              Prepaid credits do not expire while your account remains active.
              Under our <strong>Miss = $0</strong> policy, calls that return no
              result or fail due to upstream/platform errors automatically refund
              the reserved credit or free-trial slot. Calls executed with your
              own matching BYOK key stored in the encrypted Vault incur $0
              platform credit fees. Creator Pro subscriptions renew monthly and
              may be canceled at any time prior to the next billing date. Unused
              prepaid credit packs are generally non-refundable once consumed,
              except where required by law or for duplicate/erroneous billing
              reported within 14 days.
            </p>
          </div>

          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              5. BYOK Keys, Acceptable Use &amp; Fair Use
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              You are solely responsible for third-party API keys (such as
              OpenAI, Google Gemini, Anthropic, OpenRouter, or YouTube Data API
              v3) that you store in the Console BYOK Vault and for complying with
              those providers&apos; terms. You agree not to abuse rate limits,
              circumvent multi-tenant workspace isolation, attempt SSRF or
              unauthorized network probing, or create multiple accounts to farm
              free trial quotas.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-zinc-800 pt-4 text-xs text-zinc-400">
          <Link href="/pricing" className="text-indigo-400 hover:text-indigo-300">
            Pricing
          </Link>
          <Link href="/privacy" className="text-indigo-400 hover:text-indigo-300">
            Privacy Policy
          </Link>
          <Link href="/console" className="text-indigo-400 hover:text-indigo-300">
            API &amp; Credit Console
          </Link>
        </div>
      </section>
    </div>
  );
}

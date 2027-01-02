import type { CheckoutPackId, CreditPackMeta } from './types.js';

/** 1 Creator Credit = 1,000 micro-USD ($0.001) */
export const MICROS_PER_CREDIT = 1_000;

export function microsToCredits(micros: number): number {
  if (!Number.isFinite(micros)) return 0;
  return Math.round(micros / MICROS_PER_CREDIT);
}

export function creditsToMicros(credits: number): number {
  if (!Number.isFinite(credits)) return 0;
  return Math.round(credits * MICROS_PER_CREDIT);
}

export function formatCredits(
  micros: number,
  options?: { withUnit?: boolean; compact?: boolean },
): string {
  const credits = microsToCredits(micros);
  const formatted = options?.compact && Math.abs(credits) >= 10_000
    ? `${(credits / 1_000).toFixed(credits % 1_000 === 0 ? 0 : 1)}K`
    : credits.toLocaleString('en-US');
  if (options?.withUnit === false) {
    return formatted;
  }
  return `${formatted} ${Math.abs(credits) === 1 ? 'credit' : 'credits'}`;
}

export function formatMicroUsd(micros: number): string {
  if (!Number.isFinite(micros)) return '$0.00';
  const sign = micros < 0 ? '-' : '';
  const absDollars = Math.abs(micros) / 1_000_000;
  if (absDollars === 0) return '$0.00';
  if (absDollars < 0.01) {
    return `${sign}$${absDollars.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}`;
  }
  if (absDollars < 1) {
    return `${sign}$${absDollars.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`;
  }
  return `${sign}$${absDollars.toFixed(2)}`;
}

export const TOOL_PRICING_BY_ID: Record<
  string,
  { priceUsdMicros: number; byokFree: boolean }
> = {
  'youtube.search_niche_outliers': { priceUsdMicros: 8_000, byokFree: false },
  'youtube.analyze_channel_outliers': { priceUsdMicros: 5_000, byokFree: false },
  'youtube.get_video_breakdown': { priceUsdMicros: 3_000, byokFree: false },
  'youtube.research_keywords': { priceUsdMicros: 6_000, byokFree: false },
  'youtube.retention_heatmap': { priceUsdMicros: 4_000, byokFree: false },
  'youtube.mine_comments': { priceUsdMicros: 5_000, byokFree: false },
  'youtube.sponsor_intel': { priceUsdMicros: 4_000, byokFree: false },
  'ypp.audit_channel': { priceUsdMicros: 15_000, byokFree: false },
  'ypp.ai_review': { priceUsdMicros: 12_000, byokFree: true },
  'ypp.pre_publish_check': { priceUsdMicros: 12_000, byokFree: false },
  'ypp.audit_portfolio': { priceUsdMicros: 10_000, byokFree: false },
  'ai.analyze_outlier': { priceUsdMicros: 20_000, byokFree: true },
  'ai.coach_chat': { priceUsdMicros: 10_000, byokFree: true },
  'workspace.manage_swipe_file': { priceUsdMicros: 0, byokFree: false },
  'workspace.manage_watchlist': { priceUsdMicros: 2_000, byokFree: false },
};

export const TOOL_CREDITS_BY_ID: Record<string, number> = Object.fromEntries(
  Object.entries(TOOL_PRICING_BY_ID).map(([id, pricing]) => [
    id,
    microsToCredits(pricing.priceUsdMicros),
  ]),
);

export function getToolCreditCost(toolId: string): number {
  return TOOL_CREDITS_BY_ID[toolId] ?? 0;
}

export const CREDIT_PACKS: Record<CheckoutPackId, CreditPackMeta> = {
  pack_5: {
    id: 'pack_5',
    name: 'Starter Pack',
    priceUsd: 5,
    credits: 5_000,
    micros: 5_000_000,
    interval: 'one_time',
    tagline: '~330 YPP safety audits or 625 outlier searches. Never expires.',
  },
  pack_20: {
    id: 'pack_20',
    name: 'Creator Pack',
    priceUsd: 20,
    credits: 20_000,
    micros: 20_000_000,
    interval: 'one_time',
    tagline: '~1,330 YPP audits or 1,000 AI Studio analyses. Never expires.',
    highlight: true,
  },
  pack_50: {
    id: 'pack_50',
    name: 'Studio Pack',
    priceUsd: 50,
    credits: 50_000,
    micros: 50_000_000,
    interval: 'one_time',
    tagline: 'Built for agencies & multi-channel networks. Never expires.',
  },
  pro_monthly: {
    id: 'pro_monthly',
    name: 'Creator Pro',
    priceUsd: 15,
    credits: null,
    micros: null,
    interval: 'monthly',
    tagline: '50,000 fair-use credits/mo for research & AI Studio (5,000 AI cr/day; BYOK exempt).',
    highlight: true,
  },
};

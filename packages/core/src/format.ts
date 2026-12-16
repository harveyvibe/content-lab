import type { OutlierTier } from './types.js';

export function formatCompactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(abs >= 10_000_000_000 ? 0 : 1)}B`;
  }
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  }
  if (abs >= 1_000) {
    return `${(value / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}K`;
  }
  return Math.round(value).toLocaleString('en-US');
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) {
    return '0:00';
  }
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export function formatMultiplier(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return '0.0x';
  }
  if (score >= 100) {
    return `${Math.round(score)}x`;
  }
  if (score >= 10) {
    return `${score.toFixed(1)}x`;
  }
  return `${score.toFixed(2).replace(/\.00$/, '.0')}x`;
}

export function formatRelativeAge(
  publishedAt: string | null | undefined,
  fallbackText?: string | null,
): string {
  if (!publishedAt) {
    return fallbackText || 'Unknown date';
  }
  const timestamp = Date.parse(publishedAt);
  if (Number.isNaN(timestamp)) {
    return fallbackText || 'Unknown date';
  }
  const diffMs = Math.max(0, Date.now() - timestamp);
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 1) {
    const mins = Math.max(1, Math.floor(diffMs / 60_000));
    return `${mins}m ago`;
  }
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  if (days < 7) {
    return `${days}d ago`;
  }
  const weeks = Math.floor(days / 7);
  if (days < 30) {
    return `${weeks}w ago`;
  }
  const months = Math.floor(days / 30);
  if (days < 365) {
    return `${months}mo ago`;
  }
  const years = Math.floor(days / 365);
  return `${years}y ago`;
}

export function formatTimestampMs(ms: number): string {
  return formatDuration(Math.floor(Math.max(0, ms) / 1000));
}

export interface OutlierTierMeta {
  tier: OutlierTier;
  label: string;
  thresholdLabel: string;
  badgeClass: string;
  accentHex: string;
}

const TIER_MAP: Record<OutlierTier, OutlierTierMeta> = {
  mega: {
    tier: 'mega',
    label: 'Mega Outlier',
    thresholdLabel: '10x+',
    badgeClass:
      'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-[0_0_16px_rgba(244,63,94,0.28)]',
    accentHex: '#f43f5e',
  },
  strong: {
    tier: 'strong',
    label: 'Strong Outlier',
    thresholdLabel: '3x – 9.9x',
    badgeClass:
      'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-[0_0_14px_rgba(245,158,11,0.22)]',
    accentHex: '#f59e0b',
  },
  above_avg: {
    tier: 'above_avg',
    label: 'Above Average',
    thresholdLabel: '1.5x – 2.9x',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40',
    accentHex: '#10b981',
  },
  normal: {
    tier: 'normal',
    label: 'Baseline',
    thresholdLabel: '0.7x – 1.4x',
    badgeClass: 'bg-zinc-700/50 text-zinc-300 border border-zinc-600/50',
    accentHex: '#71717a',
  },
  underperforming: {
    tier: 'underperforming',
    label: 'Below Baseline',
    thresholdLabel: '< 0.7x',
    badgeClass: 'bg-zinc-800/70 text-zinc-400 border border-zinc-700/60',
    accentHex: '#52525b',
  },
};

export function getOutlierTierMeta(tier: OutlierTier): OutlierTierMeta {
  return TIER_MAP[tier];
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

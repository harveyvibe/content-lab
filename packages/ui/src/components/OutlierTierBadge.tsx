import * as React from 'react';
import { Flame } from 'lucide-react';
import {
  formatMultiplier,
  getOutlierTierMeta,
  type OutlierTier,
} from '@content-lab/core/client';
import { cn } from '../lib/cn';

const TIER_STYLE_VARS: Record<
  OutlierTier,
  { backgroundColor: string; color: string; borderColor: string }
> = {
  mega: {
    backgroundColor: 'var(--cl-tier-mega-bg)',
    color: 'var(--cl-tier-mega-fg)',
    borderColor: 'var(--cl-tier-mega-border)',
  },
  strong: {
    backgroundColor: 'var(--cl-tier-strong-bg)',
    color: 'var(--cl-tier-strong-fg)',
    borderColor: 'var(--cl-tier-strong-border)',
  },
  above_avg: {
    backgroundColor: 'var(--cl-tier-above-bg)',
    color: 'var(--cl-tier-above-fg)',
    borderColor: 'var(--cl-tier-above-border)',
  },
  normal: {
    backgroundColor: 'var(--cl-tier-normal-bg)',
    color: 'var(--cl-tier-normal-fg)',
    borderColor: 'var(--cl-tier-normal-border)',
  },
  underperforming: {
    backgroundColor: 'var(--cl-tier-low-bg)',
    color: 'var(--cl-tier-low-fg)',
    borderColor: 'var(--cl-tier-low-border)',
  },
};

export interface OutlierTierBadgeProps {
  tier: OutlierTier;
  score?: number;
  showIcon?: boolean;
  showLabel?: boolean;
  className?: string;
}

export function OutlierTierBadge({
  tier,
  score,
  showIcon = true,
  showLabel = false,
  className,
}: OutlierTierBadgeProps) {
  const meta = getOutlierTierMeta(tier);
  const style = TIER_STYLE_VARS[tier];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold tabular-nums backdrop-blur-md',
        className,
      )}
      style={style}
      title={`${meta.label} (${meta.thresholdLabel})`}
    >
      {showIcon && <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      {score !== undefined ? formatMultiplier(score) : meta.thresholdLabel}
      {showLabel ? <span className="font-semibold">· {meta.label}</span> : null}
    </span>
  );
}

'use client';

import type { AppSettings } from '@content-lab/core/client';
import { getToolCreditCost } from '@content-lab/cloud/client';
import { VideoStudioClient } from '@content-lab/ui';
import {
  dispatchQuotaRefresh,
  notifyUpgradeFromResponse,
} from '@/lib/saas-bus';

export function SaasVideoStudio({
  videoId,
  initialSettings,
  statusBadgeText,
}: {
  videoId: string;
  initialSettings: AppSettings;
  statusBadgeText: string;
}) {
  const aiCredits = getToolCreditCost('ai.analyze_outlier');

  return (
    <VideoStudioClient
      videoId={videoId}
      initialSettings={initialSettings}
      aiMode="managed"
      backHref="/discover"
      backLabel="Back to Discover Outliers"
      channelHrefPrefix="/channel"
      settingsHref="/account"
      settingsLabel="Open Account Settings"
      aiStatusBadgeText={statusBadgeText}
      renderAiActionBadge={() => (
        <span className="rounded-lg border border-cl-border bg-cl-surface px-2.5 py-1 text-[11px] font-semibold tabular-nums text-cl-ink-secondary">
          {aiCredits} credits / run
        </span>
      )}
      onApiError={notifyUpgradeFromResponse}
      onActionSuccess={dispatchQuotaRefresh}
    />
  );
}

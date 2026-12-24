'use client';

import type { CheckoutPackId, GatewayWorkspaceRecord } from '@content-lab/cloud/client';

export interface UpgradeEventDetail {
  status: number;
  code?: string;
  error?: string;
}

export interface AuthMeSnapshot {
  authenticated: boolean;
  googleEnabled: boolean;
  user: {
    id: string;
    email: string;
    name: string;
    image?: string | null;
  } | null;
  workspace:
    | (GatewayWorkspaceRecord & {
        freeAuditsRemaining: number;
        freeTrialsRemaining: number;
      })
    | null;
}

export function dispatchUpgradeEvent(detail: UpgradeEventDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<UpgradeEventDetail>('clab:upgrade', { detail }),
  );
}

export function dispatchQuotaRefresh(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('clab:quota-updated'));
}

export function notifyUpgradeFromResponse(
  status: number,
  payload?: unknown,
): boolean {
  if (status !== 401 && status !== 402 && status !== 429) {
    return false;
  }
  const obj =
    payload && typeof payload === 'object'
      ? (payload as { code?: unknown; error?: unknown })
      : null;
  const code = typeof obj?.code === 'string' ? obj.code : undefined;
  const error = typeof obj?.error === 'string' ? obj.error : undefined;
  dispatchUpgradeEvent({ status, code, error });
  dispatchQuotaRefresh();
  return true;
}

export async function startPolarCheckout(
  packId: CheckoutPackId,
): Promise<string> {
  const res = await fetch('/api/billing/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ packId }),
  });
  const json = (await res.json()) as {
    checkoutUrl?: string;
    code?: string;
    error?: string;
  };
  if (!res.ok) {
    notifyUpgradeFromResponse(res.status, json);
    throw new Error(json.error || 'Could not start checkout session.');
  }
  if (!json.checkoutUrl) {
    throw new Error('Checkout URL was not returned by the server.');
  }
  return json.checkoutUrl;
}

export async function openPolarPortal(): Promise<string> {
  const res = await fetch('/api/billing/portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const json = (await res.json()) as {
    portalUrl?: string;
    code?: string;
    error?: string;
  };
  if (!res.ok) {
    notifyUpgradeFromResponse(res.status, json);
    throw new Error(json.error || 'Could not open subscription portal.');
  }
  if (!json.portalUrl) {
    throw new Error('Subscription portal URL was not returned.');
  }
  return json.portalUrl;
}

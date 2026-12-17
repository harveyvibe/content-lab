import type { CheckoutPackId } from '../types.js';

const PRODUCT_ENV_BY_PACK: Record<CheckoutPackId, string> = {
  pack_5: 'POLAR_PRODUCT_CREDIT_5',
  pack_20: 'POLAR_PRODUCT_CREDIT_20',
  pack_50: 'POLAR_PRODUCT_CREDIT_50',
  pro_monthly: 'POLAR_PRODUCT_PRO_MONTHLY',
};

function getPolarConfig(): { accessToken: string; baseUrl: string } {
  const accessToken = process.env.POLAR_ACCESS_TOKEN?.trim();
  if (!accessToken) {
    throw new Error('POLAR_ACCESS_TOKEN is not configured.');
  }
  const baseUrl = (
    process.env.POLAR_API_BASE_URL?.trim() || 'https://api.polar.sh'
  ).replace(/\/+$/, '');
  return { accessToken, baseUrl };
}

export async function createPolarCheckoutSession(input: {
  packId: CheckoutPackId;
  workspaceId: string;
  customerEmail?: string | null;
  externalCustomerId?: string | null;
  successUrl: string;
  fetchFn?: typeof fetch;
}): Promise<{ checkoutUrl: string; checkoutId: string }> {
  const { accessToken, baseUrl } = getPolarConfig();

  const productEnvName = PRODUCT_ENV_BY_PACK[input.packId];
  const productId = process.env[productEnvName]?.trim();
  if (!productId) {
    throw new Error(`${productEnvName} is not configured.`);
  }

  const fetchImpl = input.fetchFn ?? fetch;

  const res = await fetchImpl(`${baseUrl}/v1/checkouts/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      products: [productId],
      success_url: input.successUrl,
      ...(input.customerEmail?.trim()
        ? { customer_email: input.customerEmail.trim() }
        : {}),
      ...(input.externalCustomerId?.trim()
        ? { external_customer_id: input.externalCustomerId.trim() }
        : {}),
      metadata: {
        workspaceId: input.workspaceId,
        packId: input.packId,
      },
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(
      `Polar checkout session failed (${res.status}): ${detail || res.statusText}`,
    );
  }

  const json = (await res.json()) as { id?: string; url?: string };
  if (!json.id || !json.url) {
    throw new Error('Polar checkout response missing id or url.');
  }

  return {
    checkoutId: json.id,
    checkoutUrl: json.url,
  };
}

/**
 * Lightweight self-serve Customer Portal helper using Polar's `/v1/customer-sessions/` API
 * so Pro creators can manage billing details, view invoices, or cancel subscriptions.
 */
export async function createPolarCustomerPortalSession(input: {
  customerId?: string | null;
  externalCustomerId?: string | null;
  returnUrl?: string | null;
  fetchFn?: typeof fetch;
}): Promise<{ portalUrl: string; token: string }> {
  const { accessToken, baseUrl } = getPolarConfig();
  const customerId = input.customerId?.trim();
  const externalCustomerId = input.externalCustomerId?.trim();
  if (!customerId && !externalCustomerId) {
    throw new Error(
      'Either customerId or externalCustomerId is required to create a Polar customer portal session.',
    );
  }

  const fetchImpl = input.fetchFn ?? fetch;
  const body: Record<string, unknown> = customerId
    ? { customer_id: customerId }
    : { external_customer_id: externalCustomerId };
  if (input.returnUrl?.trim()) {
    body.return_url = input.returnUrl.trim();
  }

  const res = await fetchImpl(`${baseUrl}/v1/customer-sessions/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(
      `Polar customer portal session failed (${res.status}): ${detail || res.statusText}`,
    );
  }

  const json = (await res.json()) as {
    customer_portal_url?: string;
    token?: string;
  };
  if (!json.customer_portal_url) {
    throw new Error('Polar customer session response missing customer_portal_url.');
  }

  return {
    portalUrl: json.customer_portal_url,
    token: json.token ?? '',
  };
}

import type { CheckoutPackId } from '../types.js';

const PRODUCT_ENV_BY_PACK: Record<CheckoutPackId, string> = {
  pack_5: 'POLAR_PRODUCT_CREDIT_5',
  pack_20: 'POLAR_PRODUCT_CREDIT_20',
  pack_50: 'POLAR_PRODUCT_CREDIT_50',
  pro_monthly: 'POLAR_PRODUCT_PRO_MONTHLY',
};

export async function createPolarCheckoutSession(input: {
  packId: CheckoutPackId;
  workspaceId: string;
  customerEmail?: string | null;
  successUrl: string;
  fetchFn?: typeof fetch;
}): Promise<{ checkoutUrl: string; checkoutId: string }> {
  const accessToken = process.env.POLAR_ACCESS_TOKEN?.trim();
  if (!accessToken) {
    throw new Error('POLAR_ACCESS_TOKEN is not configured.');
  }

  const productEnvName = PRODUCT_ENV_BY_PACK[input.packId];
  const productId = process.env[productEnvName]?.trim();
  if (!productId) {
    throw new Error(`${productEnvName} is not configured.`);
  }

  const baseUrl = (
    process.env.POLAR_API_BASE_URL?.trim() || 'https://api.polar.sh'
  ).replace(/\/+$/, '');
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

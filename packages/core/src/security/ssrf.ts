import dns from 'node:dns/promises';
import net from 'node:net';

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

export interface AssertSafeUrlOptions {
  allowHttpLocalhost?: boolean;
  dnsLookup?: (host: string) => Promise<Array<{ address: string }>>;
}

export interface SafeFetchExternalOptions extends AssertSafeUrlOptions {
  maxBytes?: number;
  timeoutMs?: number;
  init?: RequestInit;
  fetchFn?: typeof fetch;
}

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 6000;
const MAX_REDIRECT_HOPS = 2;

function parseIpv4Octets(raw: string): [number, number, number, number] | null {
  const parts = raw.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    const val = Number.parseInt(part, 10);
    if (val < 0 || val > 255) return null;
    octets.push(val);
  }
  return [octets[0]!, octets[1]!, octets[2]!, octets[3]!];
}

function isPrivateOrReservedIpv4Octets(
  a: number,
  b: number,
  c: number,
  _d: number,
): boolean {
  // 0.0.0.0/8 (this network)
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC 1918)
  if (a === 10) return true;
  // 100.64.0.0/10 (CGNAT / shared address space)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC 1918)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24 (IETF protocol assignments)
  if (a === 192 && b === 0 && c === 0) return true;
  // 192.168.0.0/16 (RFC 1918)
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 (benchmarking)
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved/broadcast)
  if (a >= 224) return true;
  return false;
}

function parseHexGroups(segment: string, isTrailing: boolean): number[] | null {
  if (!segment) return [];
  const rawParts = segment.split(':');
  const groups: number[] = [];

  for (let i = 0; i < rawParts.length; i += 1) {
    const token = rawParts[i]!;
    if (!token) return null;
    if (token.includes('.')) {
      if (!isTrailing || i !== rawParts.length - 1) return null;
      const octets = parseIpv4Octets(token);
      if (!octets) return null;
      groups.push((octets[0] << 8) | octets[1]);
      groups.push((octets[2] << 8) | octets[3]);
    } else {
      if (!/^[0-9a-fA-F]{1,4}$/.test(token)) return null;
      groups.push(Number.parseInt(token, 16));
    }
  }

  return groups;
}

function parseIpv6Hextets(raw: string): number[] | null {
  const dcParts = raw.split('::');
  if (dcParts.length > 2) return null;

  if (dcParts.length === 1) {
    const groups = parseHexGroups(dcParts[0]!, true);
    if (!groups || groups.length !== 8) return null;
    return groups;
  }

  const left = parseHexGroups(dcParts[0]!, false);
  const right = parseHexGroups(dcParts[1]!, true);
  if (!left || !right) return null;
  const zeroFill = 8 - (left.length + right.length);
  if (zeroFill < 1) return null;

  return [...left, ...new Array<number>(zeroFill).fill(0), ...right];
}

function isPrivateOrReservedIpv6Hextets(h: number[]): boolean {
  const h0 = h[0]!;
  const h1 = h[1]!;
  const h2 = h[2]!;
  const h3 = h[3]!;
  const h4 = h[4]!;
  const h5 = h[5]!;
  const h6 = h[6]!;
  const h7 = h[7]!;

  // :: (unspecified)
  if (h.every((x) => x === 0)) return true;

  // ::1 (loopback)
  if (
    h0 === 0 &&
    h1 === 0 &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0 &&
    h6 === 0 &&
    h7 === 1
  ) {
    return true;
  }

  // ::ffff:0:0/96 (IPv4-mapped IPv6 addresses)
  if (
    h0 === 0 &&
    h1 === 0 &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0xffff
  ) {
    return true;
  }

  // ::/96 (deprecated IPv4-compatible IPv6)
  if (
    h0 === 0 &&
    h1 === 0 &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0
  ) {
    return isPrivateOrReservedIpv4Octets(
      (h6 >> 8) & 0xff,
      h6 & 0xff,
      (h7 >> 8) & 0xff,
      h7 & 0xff,
    );
  }

  // 64:ff9b::/96 (NAT64 well-known prefix)
  if (
    h0 === 0x0064 &&
    h1 === 0xff9b &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0
  ) {
    return isPrivateOrReservedIpv4Octets(
      (h6 >> 8) & 0xff,
      h6 & 0xff,
      (h7 >> 8) & 0xff,
      h7 & 0xff,
    );
  }

  // 64:ff9b:1::/48 (NAT64 local-use)
  if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0x0001) return true;

  // 100::/64 (discard-only)
  if (h0 === 0x0100 && h1 === 0 && h2 === 0 && h3 === 0) return true;

  // fc00::/7 (Unique Local Addresses)
  if ((h0 & 0xfe00) === 0xfc00) return true;

  // fe80::/10 (Link-local unicast)
  if ((h0 & 0xffc0) === 0xfe80) return true;

  // fec0::/10 (Deprecated site-local)
  if ((h0 & 0xffc0) === 0xfec0) return true;

  // ff00::/8 (Multicast)
  if ((h0 & 0xff00) === 0xff00) return true;

  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  let clean = ip.trim();
  if (!clean) return true;
  if (clean.startsWith('[') && clean.endsWith(']')) {
    clean = clean.slice(1, -1);
  }
  const zoneIdx = clean.indexOf('%');
  if (zoneIdx !== -1) {
    clean = clean.slice(0, zoneIdx);
  }
  if (!clean) return true;

  const v4 = parseIpv4Octets(clean);
  if (v4) {
    return isPrivateOrReservedIpv4Octets(v4[0], v4[1], v4[2], v4[3]);
  }

  const v6 = parseIpv6Hextets(clean);
  if (v6) {
    return isPrivateOrReservedIpv6Hextets(v6);
  }

  // Fail closed on unparseable IP inputs
  return true;
}

export async function assertSafeExternalUrl(
  rawUrl: string,
  options: AssertSafeUrlOptions = {},
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError(`Invalid external URL: "${rawUrl}"`);
  }

  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError(
      'External URLs must not contain embedded credentials.',
    );
  }

  const bareHost = parsed.hostname.replace(/^\[(.*)\]$/, '$1').toLowerCase();
  if (!bareHost) {
    throw new SsrfBlockedError('External URL is missing a hostname.');
  }

  const isLocalhost =
    bareHost === 'localhost' || bareHost === '127.0.0.1' || bareHost === '::1';

  if (options.allowHttpLocalhost) {
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new SsrfBlockedError(
        `Blocked unsupported URL scheme: ${parsed.protocol}`,
      );
    }
    if (parsed.protocol === 'http:' && !isLocalhost) {
      throw new SsrfBlockedError(
        `Blocked insecure HTTP URL for non-localhost host: ${bareHost}`,
      );
    }
    if (isLocalhost) {
      return parsed;
    }
  } else {
    if (parsed.protocol !== 'https:') {
      throw new SsrfBlockedError(
        `Blocked non-HTTPS URL scheme: ${parsed.protocol}`,
      );
    }
  }

  if (
    bareHost === 'localhost' ||
    bareHost.endsWith('.localhost') ||
    bareHost.endsWith('.local') ||
    bareHost.endsWith('.internal')
  ) {
    throw new SsrfBlockedError(
      `Blocked internal or localhost hostname: ${bareHost}`,
    );
  }

  if (net.isIP(bareHost) !== 0) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new SsrfBlockedError(
        `Blocked private or reserved IP address: ${bareHost}`,
      );
    }
    return parsed;
  }

  let records: Array<{ address: string }>;
  try {
    records = options.dnsLookup
      ? await options.dnsLookup(bareHost)
      : await dns.lookup(bareHost, { all: true });
  } catch (err) {
    throw new SsrfBlockedError(
      `DNS lookup failed for external host "${bareHost}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!records || records.length === 0) {
    throw new SsrfBlockedError(
      `DNS resolution returned no addresses for "${bareHost}".`,
    );
  }

  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new SsrfBlockedError(
        `Blocked host "${bareHost}" resolving to private/reserved IP (${rec.address}).`,
      );
    }
  }

  return parsed;
}

async function readResponseBodyWithLimit(
  res: Response,
  maxBytes: number,
): Promise<Buffer> {
  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      await res.body?.cancel().catch(() => {});
      throw new SsrfBlockedError(
        `External response Content-Length (${declaredLength} bytes) exceeds limit of ${maxBytes} bytes.`,
      );
    }
  }

  if (!res.body) {
    return Buffer.alloc(0);
  }

  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new SsrfBlockedError(
          `External response body exceeds limit of ${maxBytes} bytes.`,
        );
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, totalBytes);
}

export async function safeFetchExternal(
  rawUrl: string,
  options: SafeFetchExternalOptions = {},
): Promise<{ res: Response; bodyBuffer: Buffer }> {
  const maxBytes = Math.max(1, options.maxBytes ?? DEFAULT_MAX_BYTES);
  const timeoutMs = Math.max(100, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const fetchFn = options.fetchFn ?? fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`External request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  const parentSignal = options.init?.signal;
  const onParentAbort = () => {
    controller.abort(parentSignal?.reason);
  };
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort(parentSignal.reason);
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  try {
    let currentUrl = rawUrl;

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
      const validatedUrl = await assertSafeExternalUrl(currentUrl, options);
      const res = await fetchFn(validatedUrl.toString(), {
        ...options.init,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => {});
        const location = res.headers.get('location');
        if (!location) {
          throw new SsrfBlockedError(
            `External redirect (${res.status}) missing Location header.`,
          );
        }
        if (hop >= MAX_REDIRECT_HOPS) {
          throw new SsrfBlockedError(
            `Exceeded maximum redirect hops (${MAX_REDIRECT_HOPS}).`,
          );
        }
        currentUrl = new URL(location, validatedUrl).toString();
        continue;
      }

      const bodyBuffer = await readResponseBodyWithLimit(res, maxBytes);
      return { res, bodyBuffer };
    }

    throw new SsrfBlockedError(
      `Exceeded maximum redirect hops (${MAX_REDIRECT_HOPS}).`,
    );
  } finally {
    clearTimeout(timer);
    if (parentSignal) {
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
}

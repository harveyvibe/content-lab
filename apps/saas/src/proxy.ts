import { NextRequest, NextResponse } from 'next/server';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isCsrfExemptPath(pathname: string): boolean {
  return (
    pathname.startsWith('/api/v1/') ||
    pathname === '/api/v1' ||
    pathname.startsWith('/api/mcp') ||
    pathname.startsWith('/mcp') ||
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/auth'
  );
}

function hasSessionCookie(request: NextRequest): boolean {
  for (const cookie of request.cookies.getAll()) {
    if (
      (cookie.name.includes('better-auth.session_token') ||
        cookie.name.includes('better-auth.session_data')) &&
      Boolean(cookie.value)
    ) {
      return true;
    }
  }
  return false;
}

function parseUrlHost(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).host.toLowerCase() || null;
  } catch {
    return null;
  }
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;

  if (pathname === '/settings' || pathname.startsWith('/settings/')) {
    return NextResponse.redirect(new URL('/account', request.url));
  }

  if (
    MUTATING_METHODS.has(request.method.toUpperCase()) &&
    !isCsrfExemptPath(pathname)
  ) {
    const allowedHosts = new Set<string>();
    const forwardedHost = request.headers.get('x-forwarded-host');
    if (forwardedHost) {
      for (const candidate of forwardedHost.split(',')) {
        const cleaned = candidate.trim().toLowerCase();
        if (cleaned) allowedHosts.add(cleaned);
      }
    }
    for (const candidate of [
      request.headers.get('host'),
      request.nextUrl.host,
    ]) {
      const cleaned = candidate?.trim().toLowerCase();
      if (cleaned) allowedHosts.add(cleaned);
    }

    const originHeader = request.headers.get('origin');
    if (originHeader !== null) {
      const originHost = parseUrlHost(originHeader);
      if (!originHost || allowedHosts.size === 0 || !allowedHosts.has(originHost)) {
        return NextResponse.json(
          { error: 'Invalid request origin' },
          { status: 403 },
        );
      }
    } else if (hasSessionCookie(request)) {
      const refererHost = parseUrlHost(request.headers.get('referer'));
      if (!refererHost || allowedHosts.size === 0 || !allowedHosts.has(refererHost)) {
        return NextResponse.json(
          { error: 'Invalid request origin' },
          { status: 403 },
        );
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};

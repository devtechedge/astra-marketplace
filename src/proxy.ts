import { NextRequest, NextResponse } from 'next/server';
import { applySecurityHeaders, isAllowedOrigin } from './lib/security/http';
import { SESSION_COOKIE, sessionCookieOptions, verifySession } from './lib/security/session';

const protectedPrefixes = [
  { prefix: '/admin', roles: ['ADMIN', 'MODERATOR', 'MARKETING', 'FINANCE', 'SUPPORT'] },
  { prefix: '/seller', roles: ['SELLER', 'ADMIN'] },
  { prefix: '/checkout', roles: ['CUSTOMER', 'MEMBER', 'ADMIN'] },
  { prefix: '/account', roles: ['CUSTOMER', 'MEMBER', 'ADMIN'] },
  { prefix: '/orders', roles: ['CUSTOMER', 'MEMBER', 'ADMIN'] }
];

function clearLegacyRoleCookie(res: NextResponse) {
  // Legacy role cookie is never trusted; clear it with standard cookie attributes.
  res.cookies.set('astra-role', '', { ...sessionCookieOptions(), maxAge: 0 });
}

function withHeaders(res: NextResponse) {
  applySecurityHeaders(res.headers);
  clearLegacyRoleCookie(res);
  return res;
}

export async function proxy(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const method = req.method.toUpperCase();

  if (
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
    pathname.startsWith('/api') &&
    !pathname.startsWith('/api/payments/webhook') &&
    !isAllowedOrigin(req)
  ) {
    const denied = withHeaders(NextResponse.json({ error: 'Origin not allowed' }, { status: 403 }));
    return denied;
  }

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token) : null;
  const role = session?.role;
  const match = protectedPrefixes.find(item => pathname === item.prefix || pathname.startsWith(`${item.prefix}/`));
  if (match && (!role || !match.roles.includes(role))) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', pathname);
    return withHeaders(NextResponse.redirect(url));
  }

  return withHeaders(NextResponse.next());
}

// Static assets are served directly (headers come from next.config.ts / vercel.json);
// running HMAC session verification and cookie writes on every image was wasted work.
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|favicon.svg|robots.txt|og.png|products/).*)']
};

export function buildContentSecurityPolicy(isDev: boolean): string {
  const scriptSrc = isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'";
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "font-src 'self' data:",
    "img-src 'self' data: blob:",
    "style-src 'self' 'unsafe-inline'",
    scriptSrc,
    "connect-src 'self'"
  ].join('; ');
}

export function buildSecurityHeaders(isDev: boolean): Record<string, string> {
  return {
    'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'cross-origin-opener-policy': 'same-origin',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-dns-prefetch-control': 'off',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'content-security-policy': buildContentSecurityPolicy(isDev)
  };
}

export const securityHeaders: Record<string, string> = buildSecurityHeaders(
  process.env.NODE_ENV !== 'production'
);

export function apiError(code: string, message: string, status = 400, details?: unknown) {
  return { error: { code, message, status, details, requestId: `req-${Date.now()}` } };
}

export function requestHost(req: Request): string {
  return req.headers.get('host') || new URL(req.url).host;
}

export function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const host = requestHost(req);
  if (originHost === host) return true;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) return false;
  try {
    return originHost === new URL(appUrl).host;
  } catch {
    return false;
  }
}

export function applySecurityHeaders(headers: Headers) {
  Object.entries(securityHeaders).forEach(([key, value]) => headers.set(key, value));
}

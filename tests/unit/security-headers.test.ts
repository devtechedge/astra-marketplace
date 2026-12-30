import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  applySecurityHeaders,
  buildContentSecurityPolicy,
  buildSecurityHeaders,
  securityHeaders
} from '@/lib/security/http';

function directive(csp: string, name: string): string {
  return csp.split('; ').find(part => part.startsWith(`${name} `)) ?? '';
}

describe('security headers and CSP', () => {
  it('allows unsafe-eval in development only and omits it in production', () => {
    expect(directive(buildContentSecurityPolicy(true), 'script-src')).toBe(
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    );
    expect(directive(buildContentSecurityPolicy(false), 'script-src')).toBe(
      "script-src 'self' 'unsafe-inline'"
    );
  });

  it('locks framing, plugins, base URI, form action, fonts, and connections', () => {
    const prod = buildContentSecurityPolicy(false);
    expect(directive(prod, 'default-src')).toBe("default-src 'self'");
    expect(directive(prod, 'base-uri')).toBe("base-uri 'self'");
    expect(directive(prod, 'form-action')).toBe("form-action 'self'");
    expect(directive(prod, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive(prod, 'object-src')).toBe("object-src 'none'");
    expect(directive(prod, 'connect-src')).toBe("connect-src 'self'");
    expect(directive(prod, 'font-src')).toBe("font-src 'self' data:");
  });

  it('exports hardened transport, opener, and permission headers', () => {
    const h = buildSecurityHeaders(false);
    expect(h['strict-transport-security']).toBe('max-age=63072000; includeSubDomains; preload');
    expect(h['cross-origin-opener-policy']).toBe('same-origin');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['permissions-policy']).toBe('camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    expect(h['content-security-policy']).toBe(buildContentSecurityPolicy(false));

    const target = new Headers();
    applySecurityHeaders(target);
    expect(target.get('content-security-policy')).toBe(securityHeaders['content-security-policy']);
    expect(target.get('cross-origin-opener-policy')).toBe('same-origin');
  });

  it('keeps vercel.json production CSP identical to buildContentSecurityPolicy(false)', () => {
    const raw = readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8');
    const vercel = JSON.parse(raw) as {
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };
    const allRule = vercel.headers.find(r => r.source === '/(.*)');
    const csp = allRule?.headers.find(h => h.key === 'Content-Security-Policy');
    expect(csp?.value).toBe(buildContentSecurityPolicy(false));

    const staticRule = vercel.headers.find(r => r.source === '/_next/static/(.*)');
    const cache = staticRule?.headers.find(h => h.key === 'Cache-Control');
    expect(cache?.value).toBe('public, max-age=31536000, immutable');
  });
});

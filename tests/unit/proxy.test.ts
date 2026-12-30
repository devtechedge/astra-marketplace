import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '../../src/proxy';
import { buildContentSecurityPolicy } from '@/lib/security/http';
import { SESSION_COOKIE, signSession } from '@/lib/security/session';

function makeNextRequest(url: string, init?: RequestInit) {
  return new NextRequest(url, init);
}

describe('Next 16 proxy session and origin gates', () => {
  it('denies cross-origin mutating API requests with security headers', async () => {
    const req = makeNextRequest('http://localhost:3000/api/orders', {
      method: 'POST',
      headers: { origin: 'https://evil.example', host: 'localhost:3000' },
      body: '{}'
    });
    const res = await proxy(req);
    expect(res.status).toBe(403);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(res.headers.get('content-security-policy')).toBe(
      buildContentSecurityPolicy(process.env.NODE_ENV !== 'production')
    );
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('astra-role=');
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(cookie.toLowerCase()).toContain('samesite=lax');
  });

  it('exempts the payment webhook path from browser Origin check', async () => {
    const req = makeNextRequest('http://localhost:3000/api/payments/webhook', {
      method: 'POST',
      headers: { origin: 'https://provider.example', host: 'localhost:3000' },
      body: '{}'
    });
    const res = await proxy(req);
    expect(res.status).not.toBe(403);
  });

  it('redirects guests to /login and ignores a forged astra-role cookie', async () => {
    const req = makeNextRequest('http://localhost:3000/admin', {
      headers: { cookie: 'astra-role=ADMIN' }
    });
    const res = await proxy(req);
    expect([307, 302]).toContain(res.status);
    const location = res.headers.get('location') ?? '';
    expect(new URL(location).pathname).toBe('/login');
    expect(new URL(location).searchParams.get('next')).toBe('/admin');
  });

  it('allows a signed ADMIN session through to /admin', async () => {
    const token = await signSession({ email: 'admin@demo.com', role: 'ADMIN' });
    const req = makeNextRequest('http://localhost:3000/admin', {
      headers: { cookie: `${SESSION_COOKIE}=${token}` }
    });
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-frame-options')).toBe('DENY');
  });
});

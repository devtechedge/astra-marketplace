import { expect, test } from '@playwright/test';

test('serves CSP and security headers on pages and static product images', async ({ page, request }) => {
  const response = await page.goto('/');
  const csp = response?.headers()['content-security-policy'] ?? '';
  expect(csp.split('; ')).toEqual(
    expect.arrayContaining([
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "connect-src 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
    ])
  );
  expect(response?.headers()['x-content-type-options']).toBe('nosniff');
  expect(response?.headers()['cross-origin-opener-policy']).toBe('same-origin');

  // Static images are excluded from proxy matcher but must still get security headers.
  const img = await request.get('/products/aero-1.jpg');
  expect(img.status()).toBe(200);
  expect(img.headers()['content-security-policy']).toBeTruthy();
  expect(img.headers()['x-content-type-options']).toBe('nosniff');
});

test('proxy enforces auth redirects and cross-origin API blocks over real HTTP', async ({ page, request }) => {
  // Proxy's cookie-clear header proves proxy.ts executed (pages do not emit it).
  // Use request fixture: page.goto response.headers() filters Set-Cookie in Chromium.
  const home = await request.get('/');
  const setCookie = home.headers()['set-cookie'] ?? '';
  expect(setCookie).toContain('astra-role=');
  expect(setCookie.toLowerCase()).toContain('httponly');

  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login/);

  const denied = await request.post('/api/orders', {
    headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
    data: {}
  });
  expect(denied.status()).toBe(403);
  expect(await denied.json()).toEqual({ error: 'Origin not allowed' });
});

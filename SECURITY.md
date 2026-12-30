# Security Assessment - AstraMart (astra-marketplace)

**Date:** 2026-08-28  
**Revised:** 2026-12-30 (Next 16 `src/proxy.ts` verification, CSP dev/prod split, hardened headers, dependency refresh to 0 audit findings, test coverage)
**Scope:** Auth, XSS, injection, CORS, CSP and headers, secrets, payments, RBAC  
**Context:** Public deploy is a **demo-mode marketplace** (Vercel). Prisma + PostgreSQL are a **local production foundation**, not the live path.

---

## Executive summary

The demo NOW has: HMAC-signed session, bcrypt demo passwords on a server-only module, API RBAC, origin check, auth rate limit, webhook secret, CSP without `unsafe-eval` in production (dev-only for React refresh), HSTS, COOP. Residual: demo credentials are public by design; APP_SECRET fallback is demo-only; payments still mock; in-memory rate limit resets on cold start. Still not a real store.

| Area | Risk | Notes |
|------|------|--------|
| Authentication | **Hardened demo** | HMAC-SHA256 session cookie; bcrypt hashes in a server-only module |
| Authorization | **Hardened demo** | Next 16 proxy (`src/proxy.ts`) and APIs verify the signed session; `astra-role` is ignored |
| XSS | **Low** | React text escaping; one first-party inline theme bootstrap script (constant, no user input); CSP without `unsafe-eval` in production |
| CSP & headers | **Hardened** | CSP, HSTS, COOP, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy, immutable `/_next/static` caching |
| Dependencies | **0 audit findings** | `npm audit` and `npm audit --omit=dev` both report 0 vulnerabilities (2026-12-30) |
| Injection (SQL) | **N/A on Vercel** | Live path uses in-memory `demoData`. Prisma is parameterized **when** wired locally |
| Payments | **Mock only** | No card PAN storage; mock provider; webhook requires a shared secret header |
| Secrets in repo | **Low** | `.env` gitignored; `.env.example` has placeholders only |
| CSRF | **Low (demo)** | HttpOnly + SameSite=lax HMAC cookie; Origin host must match when present |
| CORS | **N/A** | Same-origin Next.js API routes; mismatched Origin is 403 |
| Build config | **OK** | `ignoreBuildErrors: false`, `poweredByHeader: false`, `tsc --noEmit` in CI |

**Overall (public Vercel demo):** Low residual risk - seeded data, mock payments, no live database or payment capture. Residual: public demo credentials, APP_SECRET fallback, mock payments, in-memory rate limit. Still not a real store.

**Overall (if this were production with real money/PII):** Do not claim NextAuth or a real payment processor. Rotate APP_SECRET, persist users, and stop publishing demo passwords.

---

## 1. Authentication & session

**Findings**
- Login uses bcrypt compare against hashes in `src/lib/server/demoUsers.ts` (server-only).
- Login sets HMAC `astra-session` only (HttpOnly, SameSite=lax, 8h). `astra-role` is cleared.
- Token is HMAC-SHA256 over a base64url payload with 8h expiry and timing-safe verify.
- Demo credentials are documented in the README on purpose (portfolio DX).

**Verdict:** Hardened demo session. Still not NextAuth or production IAM.

**Residual:** demo credentials remain on the login page by design.

---

## 2. Authorization / RBAC

**Findings**
- `src/lib/services/rbac.ts` is an allow-list helper (`can(role, permission)`).
- `src/proxy.ts` (Next.js 16 proxy; previously `middleware.ts` at repo root) gates `/admin`, `/seller`, `/checkout`, `/account`, `/orders` using the verified HMAC session, treating missing/invalid cookies as GUEST (never CUSTOMER).
  - **Placement matters:** with a `src/` layout, Next 16 did not register a root-level `proxy.ts` (no build error, `/admin` stayed 200 to guests in local dev). Moving it to `src/proxy.ts` and clearing `.next` made it execute: guests get `307` to `/login?next=%2Fadmin`, cross-origin mutating `/api` gets `403`, and public `/` responses carry the proxy's `Set-Cookie: astra-role=; Max-Age=0; HttpOnly; SameSite=lax`. Unit tests call `proxy()` directly; Playwright tests assert these over real HTTP.
  - Static assets (`_next/static`, `_next/image`, `favicon.ico`, `favicon.svg`, `robots.txt`, `og.png`, `products/`) are excluded from the proxy matcher so session HMAC verification and cookie writes are not run per image; they still receive full security headers from `next.config.ts` and `vercel.json`.
- API routes are thin wrappers around the demo repository; private and mutating routes now call requireSession with role allow-lists.

**Accepted for portfolio demo.** Not accepted for a public production marketplace.

---

## 3. XSS

- One first-party `dangerouslySetInnerHTML` exists: the constant `THEME_BOOT` string in `src/app/layout.tsx` that applies `data-theme` before paint (no user input, no interpolation).
- Product titles, reviews, tickets render as React text → default escaping.
- CSP comes from one builder (`src/lib/security/http.ts`, `buildSecurityHeaders`/`buildContentSecurityPolicy`) shared by `src/proxy.ts`, `next.config.ts`, and `vercel.json`:
  - Production: `default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; font-src 'self' data:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'`.
  - `'unsafe-eval'` is added to `script-src` in development only (React dev runtime); production omits it. `'unsafe-inline'` remains for Next.js streamed inline scripts.
  - `vercel.json` CSP equality with `buildContentSecurityPolicy(false)` is asserted in `tests/unit/security-headers.test.ts`.
- Overlay scrollbars are CSS-only (no extra script).

---

## 4. Injection

- Vercel path: no SQL. Zod validates login/register/order/ticket payloads (`src/lib/validation.ts`).
- Local Prisma path: use the generated client only (parameterized). Never interpolate `DATABASE_URL` user input into raw SQL.

---

## 5. Payments & PII

- Checkout uses mock payment intents (`PAYMENT_PROVIDER=mock`).
- Do not store PAN/CVV. Stripe keys in `.env.example` are empty placeholders.
- Demo orders/emails are fake seed data.

---

## 6. Dependency / supply chain

**This pass**
- Dropped unused `@testing-library/react` and `@testing-library/jest-dom` (unit tests are pure helpers, not the React tree).
- **Kept** Prisma / `@prisma/client` / `bcryptjs` - they are the local production adapter + seed, not dead shadcn leftovers.
- No NextAuth, z.ai SDK, or unused Radix dump.

**2026-12-30 remediation:**
- Regenerated `package-lock.json` from scratch: upgraded `vitest` ^2.1.8 → ^5.1.2 and added `vite` ^8.4.6, upgraded `@playwright/test` ^1.49.0 → ^1.62.1, removed unused `eslint` ^8.57.1 and `eslint-config-next` ^15.5.4 (no eslint config exists; `lint` runs `tsc --noEmit`), and dropped `jsdom` ^25 after switching Vitest to `environment: 'node'` (unit tests are pure helpers, no DOM).
- That cleared all 17 open Dependabot alerts: critical `tinypool` 1.1.1 (removed from tree), critical/high `vite` 5.4.21 → 8.4.6, `vitest`/`@vitest/mocker` 2.1.9 → 5.1.2, nested `esbuild` 0.21.5 → 0.28.2 single copy, and `brace-expansion` 1.1.18 (removed with eslint 8).
- `npm audit` and `npm audit --omit=dev` both report **0 vulnerabilities**.
- `vitest.config.mts` uses `fileURLToPath` for the `@` alias (Windows-safe) and Vitest's native ESM config loader.

```bash
npm audit
npm audit --omit=dev
```

---

## 7. Secrets & config

- `.gitignore` excludes `.env`, `.env.local`.
- `.env.example` documents `DATABASE_URL`, `APP_SECRET`, `PAYMENT_WEBHOOK_SECRET`, mock providers - no live secrets.
- Never commit `STRIPE_SECRET_KEY` or database passwords.

---

## 8. HTTP surface (demo)

| Path | Auth | Notes |
|------|------|--------|
| `/` storefront | None | Seeded 18-SKU catalog with JPEGs |
| `/gift-cards` | None | Gift-card SKUs |
| `/api/products` | None | Public catalog |
| `/api/search/suggestions` | None | Public |
| `/api/coupons` | None | Public GET |
| `/api/health` | None | Liveness |
| `/api/auth/login` | Public + rate limit + origin | Sets HMAC astra-session only |
| `/checkout` | Signed session | Login required; redirects guests |
| `/account` | Signed session | Login required |
| `/orders` | Signed session | Login required |
| `/api/orders` | Signed session | GET filtered to session email unless ADMIN/SUPPORT; anonymous POST is 401 |
| `/admin/*` | Signed session | Redirects unless ADMIN-class role |
| `/api/admin/*` | Signed session | `requireSession` ADMIN-class roles |
| `/api/analytics/events` GET | Signed session | Admin dashboard metrics |
| `/api/analytics/events` POST | Origin-checked public | No session |
| `/seller/*` | Signed session | SELLER or ADMIN |
| `/api/payments/intents` | Signed session | Mock provider only |
| `/api/payments/webhook` | Shared secret header | `x-astra-webhook-secret`; no session cookie |

Hello-world placeholder APIs: none.

---

## 9. Residual risk & acceptance

**Accepted for portfolio demo**
- Public demo passwords.
- APP_SECRET fallback is demo-only.
- In-memory rate limit resets on cold start.
- In-memory repository on Vercel.
- Payments still mock.
- CSP still allows unsafe-inline for Next.js.

**Not accepted if real payments or PII go live**
- Demo credentials in the UI.
- Fallback HMAC / webhook secrets in source.
- Prisma/Postgres exposed without migrations, TLS, and least-privilege roles.

---

## 10. How to re-test

```bash
npm ci
npm test
npm run typecheck
npm run test:e2e
npm audit
npm audit --omit=dev
```

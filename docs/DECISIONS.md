# Technical Decisions Log (Hazmap)

This document records architectural and tooling decisions made during the development of **Hazmap**, including rationale and verified versions.

## 1. Framework, Runtime, and Package Manager
- **Next.js `16.5.1` (App Router, TypeScript strict, React `19.3.1`, Tailwind CSS `4.3.3`)**: Pre-initialized in the repository via `create-next-app` with `cacheComponents: true`, `partialPrefetching: true`, `reactCompiler: true`, and `@tailwindcss/turbopack`.
- **Middleware renamed to Proxy (`proxy.ts`)**: Verified in `node_modules/next/dist/docs/app/api-reference/file-conventions/middleware.md` that `middleware.ts` is deprecated in Next.js 16 in favor of `proxy.ts`. Any request-time route guard at the proxy boundary will use `proxy.ts` alongside server-side role guards in Route Handlers and Server Components.
- **Dynamic route `params` and Route Handlers**: Verified in `dynamic-routes.md` and `route.md` that `params` is a `Promise` (`await params`). With `cacheComponents: true`, dynamic Server Components are wrapped in `<Suspense>` and dynamic `GET` Route Handlers call `await connection()` so they are not prerendered into stale responses at build time.
- **Package Manager (`bun@1.4.3`) on Node.js (`v24.23.0` LTS)**: The repository was pre-initialized with `packageManager: "bun@1.4.3"` and `bun.lock`, and `pnpm` is not installed in the local toolchain. We retain `bun` for fast dependency installation and script execution while running Next.js, Drizzle, `better-sqlite3`, and `sharp` on Node.js 24 LTS (`output: 'standalone'` runs `node server.js`). CI and Docker workflows use `oven-sh/setup-bun` + `bun install --frozen-lockfile`.

## 2. Database and Persistence
- **SQLite with Drizzle ORM + `better-sqlite3`**: Chosen per architecture baseline for single-replica simplicity and zero external DB dependencies. Configured with `serverExternalPackages: ['better-sqlite3', 'sharp']` in `next.config.ts`. Database file resides in `/data/hazmap.db` (configurable via `DATABASE_URL`) and uploaded WebP images reside in `/data/uploads` (`UPLOAD_DIR`).
- **Automatic Migrations at Startup**: Programmatic Drizzle migrations run automatically on server start via `src/lib/db/migrate.ts` (invoked by `instrumentation.ts` on Node.js runtime and container entrypoint), ensuring clean Docker container initialization.

## 3. Authentication & Security
- **Signed Session Cookies (`jose`) + `bcryptjs`**: Stateless HMAC-SHA256 signed JWT stored in `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie. `bcryptjs` avoids native build issues across platforms while keeping strong password hashing.
- **Runtime Environment Validation (`src/lib/env.ts`)**: Server-only Zod schema validates configuration at runtime. No `NEXT_PUBLIC_*` deployment variables are used so the Docker image remains environment-agnostic and buildable without secrets.
- **Security Headers**: Configured in `next.config.ts` (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` allowing camera & microphone only for `self`, and a practical CSP).

## 4. UI & Design System
- **Typography**: `Inter` (primary UI & bold KPI numerals) and `JetBrains Mono` (report codes, timestamps, technical labels) loaded via `next/font/google`.
- **Industrial Safety Palette**:
  - Navy `#111827` (primary dark surface & high-contrast ink)
  - Warning Orange `#D97706` (primary safety accent & section bars)
  - Safety Teal `#0F766E` (safe/compliant status & secondary accent)
  - Light Surface `#F8FAFC` / Dark Surface `#0B1120`
  - Critical Red `#DC2626` (reserved strictly for fatal incidents & overdue SLA)
- **Custom SVG Assets**: Custom Hazmap brand mark, favicon (`src/app/icon.svg`), and interactive `WorkshopMap` SVG floor plan (`1200×700`) drawn natively without third-party assets.

## 5. AI Layer (OmniRoute)
- **Server-only OpenAI-compatible Client**: Calls OmniRoute `/v1/chat/completions` strictly from server-side Route Handlers with timeout (`AI_TIMEOUT_MS`), 1 retry on network/5xx errors, structured output with JSON-mode fallback + Zod validation, prompt-injection hardening, zero-PII transmission, per-IP rate limiting, and full offline/disabled fallback (`AI_ENABLED=false`).

## 6. Docker & CI/CD Platform Decision
- **`linux/amd64` Target for GHCR**: Because `better-sqlite3` and `sharp` compile/link native binaries, QEMU-emulated `linux/arm64` builds on standard `ubuntu-latest` GitHub runners significantly increase build times. We target `linux/amd64` with GitHub Actions cache (`type=gha`) and provenance enabled, keeping image builds fast and reliable. `linux/arm64` can be added later with native ARM runners (`ubuntu-24.04-arm`).


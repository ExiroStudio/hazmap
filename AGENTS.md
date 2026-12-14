<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Hazmap Agent Guidelines

## Stack & Toolchain
- **Framework**: Next.js 16.5.1 (App Router, `cacheComponents: true`, `reactCompiler: true`, `output: 'standalone'`)
- **Language**: TypeScript (strict), React 19.3, Tailwind CSS 4.3
- **Package Manager**: `bun` (`bun.lock`), running on Node.js 24 LTS
- **Database**: SQLite via Drizzle ORM + `better-sqlite3` (stored in `/data/hazmap.db` in Docker, `./data/hazmap.db` locally)
- **Validation & Auth**: `zod`, `jose` (signed HttpOnly cookies), `bcryptjs`
- **AI Gateway**: OmniRoute OpenAI-compatible `/v1/chat/completions` (server-only)

## Commands
- `bun run dev` — Start dev server
- `bun run lint` — ESLint
- `bun run typecheck` — `tsc --noEmit`
- `bun run test` — Vitest unit/domain tests
- `bun run test:e2e` — Playwright end-to-end smoke tests
- `bun run build` — Production Next.js build
- `bun run db:generate` / `bun run db:migrate` / `bun run db:seed` — Drizzle schema & seed

## Conventions
- **Language split**: All UI copy, labels, and domain messages are in **Bahasa Indonesia** ("budaya lapor tanpa saling menyalahkan"). Code, identifiers, file names, and technical comments are in **English**.
- **Next.js 16 specifics**:
  - `middleware.ts` is deprecated; use `proxy.ts`.
  - Dynamic route `params` and `searchParams` are `Promise`s (`await params`).
  - With `cacheComponents: true`, dynamic Server Components must be wrapped in `<Suspense>`, and dynamic `GET` Route Handlers using synchronous SQLite (`better-sqlite3`) must `await connection()` from `next/server`.
- **Security & Privacy**:
  - Never expose secrets or `NEXT_PUBLIC_*` deployment config. Read runtime env via `src/lib/env.ts`.
  - Never send reporter identity (name/ID) to OmniRoute AI.
  - Never claim a report was auto-sent to Disnaker; Hazmap only prepares drafts and requires manual confirmation.
  - Always enforce role authorization on the server in Route Handlers and Server Actions.

# My Todo List

Turborepo monorepo for a todo app.

- `apps/web` — Vite + React + TypeScript + Tailwind v4 + shadcn/ui + React Router + TanStack Query
- `apps/api` — Fastify + Drizzle ORM + PostgreSQL, organized layer-first (MVC): `routes → controllers → services → repositories → db`
- `e2e` (`@repo/e2e`) — Playwright end-to-end tests
- `packages/eslint-config`, `packages/typescript-config` — shared configs

## Requirements

- Node.js >= 20
- pnpm 9
- Docker (for PostgreSQL)

## Setup (about 5 minutes)

```bash
pnpm install
pnpm --filter @repo/e2e exec playwright install
cp apps/api/.env.example apps/api/.env
docker compose up -d
pnpm --filter api db:push
pnpm dev
```

- Web: http://localhost:3000
- API liveness: http://localhost:3333/health
- API readiness (checks Postgres): http://localhost:3333/health/ready

## Common scripts

```bash
pnpm dev            # run web + api in dev (Turbo)
pnpm build          # build all
pnpm lint           # lint all
pnpm check-types    # type-check all
pnpm test           # unit/integration tests (api — requires Postgres running)
pnpm test:e2e       # Playwright E2E (boots the web app)
pnpm --filter api db:generate   # generate Drizzle migrations
pnpm --filter api db:push       # push schema to the database
pnpm --filter api db:migrate    # apply Drizzle migrations
```

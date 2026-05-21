# Med-Todo Base Scaffold Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Update (2026-05-21):** Serverless/AWS Lambda was **dropped** during implementation per a project decision. The API runs as a **Fastify Node server** (`tsx` / `src/server.ts`, `pnpm dev`). **Task 7 below (Serverless) is superseded** — `serverless.yml`, `src/lambda.ts`, `@fastify/aws-lambda`, `serverless` / `serverless-offline` / `serverless-esbuild` were not kept. References to Serverless elsewhere in this plan (Architecture, Tech Stack, Task 9 README) reflect the original plan and no longer apply.

**Goal:** Build the foundation of the `med-todo` monorepo — a Vite+Shadcn web app, a Fastify+Serverless API (layer-first MVC) backed by Drizzle/Postgres, and a separate `@repo/e2e` Playwright package — with everything installing, type-checking, linting, and running locally. No product features.

**Architecture:** Turborepo + pnpm workspaces. `apps/web` is a Vite SPA (React + Tailwind v4 + Shadcn + React Router + TanStack Query). `apps/api` is a Fastify app organized strictly by layer (`routes → controllers → services → repositories → db`), runnable as a local Node server (tsx) and as an AWS Lambda via Serverless Framework + `serverless-offline`. Postgres runs in Docker; Drizzle owns schema/migrations. A `health` module proves the full MVC chain end-to-end without modeling any feature.

**Tech Stack:** pnpm, Turborepo, TypeScript, Vite, React 19, Tailwind v4, shadcn/ui, React Router v7, TanStack Query, Fastify, `@fastify/aws-lambda`, Serverless Framework v3 (`serverless-offline` + `serverless-esbuild`), Drizzle ORM + `pg`, PostgreSQL 16 (Docker), Vitest, Playwright.

**Conventions for every task:**

- Run all commands from the repo root: `/Users/carlossantos/medprev-interview/med-todo`.
- Use `pnpm --filter <pkg> ...` instead of `cd` so commands stay root-relative.
- Commit at the end of each task with the exact message shown.
- After any `pnpm add`, the resolved versions are written into the relevant `package.json` automatically — do not hand-pin versions.

---

## Task 1: Repo cleanup, workspace config, and Postgres

**Files:**

- Delete: `apps/docs/` (already removed from disk, still tracked), `packages/ui/`
- Modify: `turbo.json`, `package.json` (root)
- Create: `docker-compose.yml`, `.gitignore` entries (root, verify)

- [ ] **Step 1: Remove the deleted `docs` app and the unused UI package**

```bash
git rm -r --ignore-unmatch apps/docs
git rm -r packages/ui
```

- [ ] **Step 2: Replace root `turbo.json`**

Replace the entire file `turbo.json` with:

```json
{
  "$schema": "https://turborepo.dev/schema.json",
  "ui": "tui",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "inputs": ["$TURBO_DEFAULT$", ".env*"],
      "outputs": ["dist/**", ".serverless/**"]
    },
    "lint": {
      "dependsOn": ["^lint"]
    },
    "check-types": {
      "dependsOn": ["^check-types"]
    },
    "test": {
      "dependsOn": ["^build"]
    },
    "test:e2e": {
      "cache": false
    },
    "db:generate": {
      "cache": false
    },
    "db:push": {
      "cache": false
    },
    "db:migrate": {
      "cache": false
    },
    "dev": {
      "cache": false,
      "persistent": true
    }
  }
}
```

- [ ] **Step 3: Add scripts to root `package.json`**

Replace the `"scripts"` block in the root `package.json` with:

```json
  "scripts": {
    "build": "turbo run build",
    "dev": "turbo run dev",
    "lint": "turbo run lint",
    "format": "prettier --write \"**/*.{ts,tsx,md}\"",
    "check-types": "turbo run check-types",
    "test": "turbo run test",
    "test:e2e": "turbo run test:e2e",
    "db:generate": "turbo run db:generate",
    "db:push": "turbo run db:push",
    "db:migrate": "turbo run db:migrate"
  },
```

- [ ] **Step 4: Create `docker-compose.yml`**

Create `docker-compose.yml`:

```yaml
services:
  postgres:
    image: postgres:16-alpine
    container_name: med-todo-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: med_todo
    ports:
      - "5432:5432"
    volumes:
      - med_todo_pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d med_todo"]
      interval: 5s
      timeout: 5s
      retries: 5

volumes:
  med_todo_pgdata:
```

- [ ] **Step 5: Reinstall and verify the workspace is consistent**

Run:

```bash
pnpm install
```

Expected: install completes with no errors; `web` is the only remaining app and `@repo/ui` is gone from the lockfile.

- [ ] **Step 6: Verify Postgres boots**

Run:

```bash
docker compose up -d
docker compose ps
```

Expected: `med-todo-postgres` is `running`/`healthy`. (Leave it running for later tasks.)

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "chore: remove docs/ui packages, wire turbo tasks and Postgres compose"
```

---

## Task 2: Rewrite `apps/web` as a Vite + React + TS SPA

**Files:**

- Delete: `apps/web/app/`, `apps/web/public/`, `apps/web/next.config.js`, `apps/web/next-env.d.ts`
- Replace: `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/eslint.config.js`, `apps/web/.gitignore`, `apps/web/README.md`
- Create: `apps/web/index.html`, `apps/web/vite.config.ts`, `apps/web/src/main.tsx`, `apps/web/src/App.tsx`, `apps/web/src/index.css`, `apps/web/src/vite-env.d.ts`

- [ ] **Step 1: Delete the Next.js boilerplate**

```bash
git rm -r apps/web/app apps/web/public apps/web/next.config.js apps/web/next-env.d.ts
```

- [ ] **Step 2: Replace `apps/web/package.json`**

```json
{
  "name": "web",
  "version": "0.1.0",
  "type": "module",
  "private": true,
  "scripts": {
    "dev": "vite --port 3000",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview --port 3000",
    "lint": "eslint . --max-warnings 0",
    "check-types": "tsc --noEmit"
  },
  "devDependencies": {
    "@repo/eslint-config": "workspace:*",
    "@repo/typescript-config": "workspace:*"
  }
}
```

- [ ] **Step 3: Install runtime + dev dependencies**

```bash
pnpm --filter web add react react-dom
pnpm --filter web add -D vite @vitejs/plugin-react typescript @types/react @types/react-dom @types/node eslint
```

Expected: versions populated under `dependencies`/`devDependencies` in `apps/web/package.json`.

- [ ] **Step 4: Create `apps/web/index.html`**

```html
<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Med Todo</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 5: Create `apps/web/vite.config.ts`**

```ts
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: { port: 3000 },
});
```

- [ ] **Step 6: Replace `apps/web/tsconfig.json`**

```json
{
  "extends": "@repo/typescript-config/base.json",
  "compilerOptions": {
    "jsx": "react-jsx",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "baseUrl": ".",
    "paths": { "@/*": ["./src/*"] },
    "types": ["node", "vite/client"]
  },
  "include": ["src", "vite.config.ts"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 7: Create source files**

`apps/web/src/vite-env.d.ts`:

```ts
/// <reference types="vite/client" />
```

`apps/web/src/index.css`:

```css
:root {
  color-scheme: light dark;
}

body {
  margin: 0;
}
```

`apps/web/src/App.tsx`:

```tsx
export default function App() {
  return <h1>Med Todo</h1>;
}
```

`apps/web/src/main.tsx`:

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

- [ ] **Step 8: Replace `apps/web/eslint.config.js`**

```js
import { config } from "@repo/eslint-config/react-internal";

/** @type {import("eslint").Linter.Config[]} */
export default config;
```

- [ ] **Step 9: Replace `apps/web/.gitignore`**

```gitignore
node_modules
dist
dist-ssr
*.local
.turbo
```

- [ ] **Step 10: Replace `apps/web/README.md`**

```markdown
# web

Vite + React + TypeScript SPA for Med Todo. See the repo root `README.md` for setup.
```

- [ ] **Step 11: Verify type-check, lint, and build**

Run:

```bash
pnpm --filter web check-types
pnpm --filter web lint
pnpm --filter web build
```

Expected: all three succeed; `apps/web/dist/` is produced by the build.

- [ ] **Step 12: Commit**

```bash
git add -A
git commit -m "feat(web): replace Next.js boilerplate with Vite + React + TS"
```

---

## Task 3: Add Tailwind v4 and shadcn/ui to `apps/web`

**Files:**

- Modify: `apps/web/vite.config.ts`, `apps/web/src/index.css`, `apps/web/src/App.tsx`
- Create (via CLI): `apps/web/components.json`, `apps/web/src/lib/utils.ts`, `apps/web/src/components/ui/button.tsx`

- [ ] **Step 1: Install Tailwind v4**

```bash
pnpm --filter web add tailwindcss @tailwindcss/vite
```

- [ ] **Step 2: Add the Tailwind plugin to `apps/web/vite.config.ts`**

Replace the file with:

```ts
import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: { port: 3000 },
});
```

- [ ] **Step 3: Replace `apps/web/src/index.css` with the Tailwind import**

```css
@import "tailwindcss";
```

- [ ] **Step 4: Run the shadcn initializer**

```bash
pnpm dlx shadcn@latest init -c apps/web -d -b neutral
```

Expected: creates `apps/web/components.json`, `apps/web/src/lib/utils.ts`, rewrites `apps/web/src/index.css` with the theme tokens (`@theme inline`, `:root`, `.dark`, `@custom-variant`), and installs `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, `tw-animate-css`.

If the CLI prompts or fails, create `apps/web/components.json` manually with this content, then re-run the command:

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "new-york",
  "rsc": false,
  "tsx": true,
  "tailwind": {
    "config": "",
    "css": "src/index.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  },
  "iconLibrary": "lucide"
}
```

- [ ] **Step 5: Add the Button component**

```bash
pnpm dlx shadcn@latest add button -c apps/web
```

Expected: `apps/web/src/components/ui/button.tsx` is created.

- [ ] **Step 6: Render the Button to prove Tailwind + shadcn work**

Replace `apps/web/src/App.tsx`:

```tsx
import { Button } from "@/components/ui/button";

export default function App() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4">
      <h1 className="text-2xl font-bold">Med Todo</h1>
      <Button>Começar</Button>
    </main>
  );
}
```

- [ ] **Step 7: Verify**

```bash
pnpm --filter web check-types
pnpm --filter web lint
pnpm --filter web build
```

Expected: all succeed; the built CSS now contains Tailwind utilities.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(web): add Tailwind v4 and shadcn/ui with Button"
```

---

## Task 4: Add React Router and TanStack Query to `apps/web`

**Files:**

- Create: `apps/web/src/routes/home.tsx`
- Modify: `apps/web/src/main.tsx`
- Delete: `apps/web/src/App.tsx`

- [ ] **Step 1: Install router and query libraries**

```bash
pnpm --filter web add react-router @tanstack/react-query
```

- [ ] **Step 2: Create the home route `apps/web/src/routes/home.tsx`**

```tsx
import { Button } from "@/components/ui/button";

export function HomePage() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4">
      <h1 className="text-2xl font-bold">Med Todo</h1>
      <Button>Começar</Button>
    </main>
  );
}
```

- [ ] **Step 3: Rewrite `apps/web/src/main.tsx` to mount both providers**

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { HomePage } from "@/routes/home";
import "./index.css";

const queryClient = new QueryClient();

const router = createBrowserRouter([
  {
    path: "/",
    element: <HomePage />,
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
```

- [ ] **Step 4: Delete the now-unused `App.tsx`**

```bash
git rm apps/web/src/App.tsx
```

- [ ] **Step 5: Verify**

```bash
pnpm --filter web check-types
pnpm --filter web lint
pnpm --filter web build
```

Expected: all succeed. (Optional manual check: `pnpm --filter web dev`, open http://localhost:3000, see "Med Todo" + button.)

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(web): wire React Router and TanStack Query providers"
```

---

## Task 5: Scaffold `apps/api` (Fastify, layer-first, health liveness)

**Files:**

- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/eslint.config.js`, `apps/api/vitest.config.ts`, `apps/api/.gitignore`, `apps/api/.env.example`, `apps/api/README.md`
- Create source: `apps/api/src/config/env.ts`, `apps/api/src/services/health.service.ts`, `apps/api/src/controllers/health.controller.ts`, `apps/api/src/routes/health.routes.ts`, `apps/api/src/routes/index.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`
- Create test: `apps/api/src/routes/health.routes.test.ts`

- [ ] **Step 1: Create `apps/api/package.json`**

```json
{
  "name": "api",
  "version": "0.1.0",
  "type": "module",
  "private": true,
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc --noEmit",
    "lint": "eslint . --max-warnings 0",
    "check-types": "tsc --noEmit",
    "test": "vitest run"
  },
  "devDependencies": {
    "@repo/eslint-config": "workspace:*",
    "@repo/typescript-config": "workspace:*"
  }
}
```

- [ ] **Step 2: Install dependencies**

```bash
pnpm --filter api add fastify dotenv
pnpm --filter api add -D tsx vitest typescript @types/node eslint
```

- [ ] **Step 3: Create `apps/api/tsconfig.json`**

```json
{
  "extends": "@repo/typescript-config/base.json",
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["src", "drizzle.config.ts", "vitest.config.ts"],
  "exclude": ["node_modules", "dist", ".serverless"]
}
```

- [ ] **Step 4: Create `apps/api/eslint.config.js`**

```js
import { config } from "@repo/eslint-config/base";

/** @type {import("eslint").Linter.Config[]} */
export default config;
```

- [ ] **Step 5: Create `apps/api/vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
```

- [ ] **Step 6: Create `apps/api/.gitignore`**

```gitignore
node_modules
dist
.serverless
.turbo
.env
.esbuild
```

- [ ] **Step 7: Create `apps/api/.env.example`**

```dotenv
NODE_ENV=development
PORT=3333
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/med_todo
```

- [ ] **Step 8: Create `apps/api/README.md`**

```markdown
# api

Fastify + Serverless API for Med Todo, organized layer-first
(`routes → controllers → services → repositories → db`). See the repo root
`README.md` for setup. Copy `.env.example` to `.env` before running.
```

- [ ] **Step 9: Create the config layer `apps/api/src/config/env.ts`**

```ts
import "dotenv/config";

const DEFAULT_PORT = 3333;

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? DEFAULT_PORT),
  databaseUrl: process.env.DATABASE_URL ?? "",
};
```

- [ ] **Step 10: Create the service layer `apps/api/src/services/health.service.ts`**

```ts
export interface LivenessResult {
  status: "ok";
  uptime: number;
}

export function getLiveness(): LivenessResult {
  return { status: "ok", uptime: process.uptime() };
}
```

- [ ] **Step 11: Create the controller layer `apps/api/src/controllers/health.controller.ts`**

```ts
import type { FastifyReply, FastifyRequest } from "fastify";
import { getLiveness } from "../services/health.service";

export async function liveness(_req: FastifyRequest, reply: FastifyReply) {
  return reply.send(getLiveness());
}
```

- [ ] **Step 12: Create the route layer**

`apps/api/src/routes/health.routes.ts`:

```ts
import type { FastifyInstance } from "fastify";
import { liveness } from "../controllers/health.controller";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", liveness);
}
```

`apps/api/src/routes/index.ts`:

```ts
import type { FastifyInstance } from "fastify";
import { healthRoutes } from "./health.routes";

export async function registerRoutes(app: FastifyInstance) {
  await app.register(healthRoutes);
}
```

- [ ] **Step 13: Create the app factory `apps/api/src/app.ts`**

```ts
import Fastify, { type FastifyInstance } from "fastify";
import { registerRoutes } from "./routes";

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: true });

  app.register(registerRoutes);

  return app;
}
```

- [ ] **Step 14: Create the local server entry `apps/api/src/server.ts`**

```ts
import { buildApp } from "./app";
import { env } from "./config/env";

const app = buildApp();

app.listen({ port: env.port, host: "0.0.0.0" }, (err, address) => {
  if (err) {
    app.log.error(err);
    process.exit(1);
  }
  app.log.info(`API listening on ${address}`);
});
```

- [ ] **Step 15: Write the failing liveness test `apps/api/src/routes/health.routes.test.ts`**

```ts
import { afterAll, beforeAll, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../app";

let app: FastifyInstance;

beforeAll(async () => {
  app = buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

it("GET /health returns ok", async () => {
  const res = await app.inject({ method: "GET", url: "/health" });
  expect(res.statusCode).toBe(200);
  expect(res.json()).toMatchObject({ status: "ok" });
});
```

- [ ] **Step 16: Run the test (it should pass once all files exist)**

```bash
pnpm --filter api test
```

Expected: 1 passing test (`GET /health returns ok`). If `buildApp` or any import is missing, the run fails — create the missing file from the steps above.

- [ ] **Step 17: Verify type-check and lint**

```bash
pnpm --filter api check-types
pnpm --filter api lint
```

Expected: both succeed.

- [ ] **Step 18: Commit**

```bash
git add -A
git commit -m "feat(api): scaffold Fastify app with layer-first health liveness"
```

---

## Task 6: Add Drizzle + Postgres and the health readiness chain

**Files:**

- Create: `apps/api/drizzle.config.ts`, `apps/api/src/models/schema.ts`, `apps/api/src/db/client.ts`, `apps/api/src/plugins/db.ts`, `apps/api/src/repositories/health.repository.ts`
- Modify: `apps/api/package.json` (db scripts), `apps/api/src/services/health.service.ts`, `apps/api/src/controllers/health.controller.ts`, `apps/api/src/routes/health.routes.ts`, `apps/api/src/app.ts`
- Create test: `apps/api/src/routes/health-ready.routes.test.ts`

- [ ] **Step 1: Install Drizzle and the Postgres driver**

```bash
pnpm --filter api add drizzle-orm pg
pnpm --filter api add -D drizzle-kit @types/pg
```

- [ ] **Step 2: Add db scripts to `apps/api/package.json`**

Add these entries to the `"scripts"` block (keep the existing ones):

```json
    "db:generate": "drizzle-kit generate",
    "db:push": "drizzle-kit push",
    "db:migrate": "drizzle-kit migrate"
```

- [ ] **Step 3: Create the empty domain schema `apps/api/src/models/schema.ts`**

```ts
// Drizzle domain tables live here. Empty for the base scaffold —
// feature tables (tasks, etc.) are added when features are built.
export {};
```

- [ ] **Step 4: Create `apps/api/drizzle.config.ts`**

```ts
import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/models/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
});
```

- [ ] **Step 5: Create the db client `apps/api/src/db/client.ts`**

```ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../config/env";
import * as schema from "../models/schema";

export const pool = new Pool({ connectionString: env.databaseUrl });
export const db = drizzle(pool, { schema });
export type Database = typeof db;
```

- [ ] **Step 6: Create the db plugin `apps/api/src/plugins/db.ts`**

```ts
import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import { db, pool } from "../db/client";

declare module "fastify" {
  interface FastifyInstance {
    db: typeof db;
  }
}

export const dbPlugin = fp(async (app: FastifyInstance) => {
  app.decorate("db", db);
  app.addHook("onClose", async () => {
    await pool.end();
  });
});
```

Then install the plugin helper:

```bash
pnpm --filter api add fastify-plugin
```

- [ ] **Step 7: Create the repository layer `apps/api/src/repositories/health.repository.ts`**

```ts
import { sql } from "drizzle-orm";
import { db } from "../db/client";

export async function pingDatabase(): Promise<void> {
  await db.execute(sql`select 1`);
}
```

- [ ] **Step 8: Extend the service layer `apps/api/src/services/health.service.ts`**

Replace the file with:

```ts
import { pingDatabase } from "../repositories/health.repository";

export interface LivenessResult {
  status: "ok";
  uptime: number;
}

export interface ReadinessResult {
  status: "ok" | "error";
  checks: { database: "up" | "down" };
}

export function getLiveness(): LivenessResult {
  return { status: "ok", uptime: process.uptime() };
}

export async function getReadiness(): Promise<ReadinessResult> {
  try {
    await pingDatabase();
    return { status: "ok", checks: { database: "up" } };
  } catch {
    return { status: "error", checks: { database: "down" } };
  }
}
```

- [ ] **Step 9: Extend the controller `apps/api/src/controllers/health.controller.ts`**

Replace the file with:

```ts
import type { FastifyReply, FastifyRequest } from "fastify";
import { getLiveness, getReadiness } from "../services/health.service";

export async function liveness(_req: FastifyRequest, reply: FastifyReply) {
  return reply.send(getLiveness());
}

export async function readiness(_req: FastifyRequest, reply: FastifyReply) {
  const result = await getReadiness();
  return reply.code(result.status === "ok" ? 200 : 503).send(result);
}
```

- [ ] **Step 10: Add the readiness route `apps/api/src/routes/health.routes.ts`**

Replace the file with:

```ts
import type { FastifyInstance } from "fastify";
import { liveness, readiness } from "../controllers/health.controller";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", liveness);
  app.get("/health/ready", readiness);
}
```

- [ ] **Step 11: Register the db plugin in `apps/api/src/app.ts`**

Replace the file with:

```ts
import Fastify, { type FastifyInstance } from "fastify";
import { dbPlugin } from "./plugins/db";
import { registerRoutes } from "./routes";

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: true });

  app.register(dbPlugin);
  app.register(registerRoutes);

  return app;
}
```

- [ ] **Step 12: Ensure `.env` exists and Postgres is up**

```bash
cp -n apps/api/.env.example apps/api/.env
docker compose up -d
```

Expected: `apps/api/.env` exists with `DATABASE_URL`; Postgres healthy.

- [ ] **Step 13: Prove the Drizzle ↔ Postgres connection via the CLI**

```bash
pnpm --filter api db:push
```

Expected: drizzle-kit connects to Postgres and reports no tables to create (empty schema) and exits 0.

- [ ] **Step 14: Write the readiness integration test `apps/api/src/routes/health-ready.routes.test.ts`**

```ts
import { afterAll, beforeAll, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../app";

let app: FastifyInstance;

beforeAll(async () => {
  app = buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

it("GET /health/ready reports the database is up", async () => {
  const res = await app.inject({ method: "GET", url: "/health/ready" });
  expect(res.statusCode).toBe(200);
  expect(res.json()).toMatchObject({
    status: "ok",
    checks: { database: "up" },
  });
});
```

- [ ] **Step 15: Run the full test suite (requires Postgres running)**

```bash
pnpm --filter api test
```

Expected: 2 passing tests (liveness + readiness). The readiness test exercises the full chain `routes → controller → service → repository → db (SELECT 1)`.

- [ ] **Step 16: Verify type-check and lint**

```bash
pnpm --filter api check-types
pnpm --filter api lint
```

Expected: both succeed.

- [ ] **Step 17: Commit**

```bash
git add -A
git commit -m "feat(api): add Drizzle/Postgres and health readiness chain"
```

---

## Task 7: Make the API serverless (offline + AWS-ready)

**Files:**

- Create: `apps/api/src/lambda.ts`, `apps/api/serverless.yml`
- Modify: `apps/api/package.json` (serverless scripts)

- [ ] **Step 1: Install Serverless Framework and plugins**

```bash
pnpm --filter api add @fastify/aws-lambda
pnpm --filter api add -D serverless@3 serverless-offline serverless-esbuild
```

- [ ] **Step 2: Create the Lambda handler `apps/api/src/lambda.ts`**

```ts
import awsLambdaFastify from "@fastify/aws-lambda";
import { buildApp } from "./app";

const app = buildApp();

export const handler = awsLambdaFastify(app);
```

- [ ] **Step 3: Create `apps/api/serverless.yml`**

```yaml
service: med-todo-api

frameworkVersion: "3"
useDotenv: true

plugins:
  - serverless-esbuild
  - serverless-offline

provider:
  name: aws
  runtime: nodejs20.x
  region: ${opt:region, 'us-east-1'}
  stage: ${opt:stage, 'dev'}
  httpApi:
    cors: true
  environment:
    NODE_ENV: ${env:NODE_ENV, 'production'}
    DATABASE_URL: ${env:DATABASE_URL, ''}

custom:
  esbuild:
    bundle: true
    minify: false
    target: node20
    platform: node
    format: cjs
    sourcemap: true
  serverless-offline:
    httpPort: 3001

functions:
  api:
    handler: src/lambda.handler
    events:
      - httpApi:
          path: /
          method: "*"
      - httpApi:
          path: /{proxy+}
          method: "*"
```

- [ ] **Step 4: Add serverless scripts to `apps/api/package.json`**

Add to the `"scripts"` block (keep existing):

```json
    "dev:offline": "serverless offline",
    "package": "serverless package"
```

- [ ] **Step 5: Verify the deployment artifact builds (no AWS account needed)**

```bash
pnpm --filter api package
```

Expected: `serverless package` bundles the TypeScript handler via esbuild and writes a zip under `apps/api/.serverless/`. No AWS credentials are required for packaging.

- [ ] **Step 6: Verify the Lambda runs locally via serverless-offline**

In one shell:

```bash
pnpm --filter api dev:offline
```

In another shell:

```bash
curl -s http://localhost:3001/health
```

Expected: `{"status":"ok","uptime":...}`. Stop the offline process afterward.

- [ ] **Step 7: Verify type-check and lint**

```bash
pnpm --filter api check-types
pnpm --filter api lint
```

Expected: both succeed.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(api): add Serverless Framework offline + AWS-ready config"
```

---

## Task 8: Create the `@repo/e2e` Playwright package

**Files:**

- Create: `e2e/package.json`, `e2e/playwright.config.ts`, `e2e/tests/smoke.spec.ts`, `e2e/.gitignore`, `e2e/README.md`
- Modify: `pnpm-workspace.yaml`

- [ ] **Step 1: Register the `e2e` workspace in `pnpm-workspace.yaml`**

Replace the file with:

```yaml
packages:
  - "apps/*"
  - "packages/*"
  - "e2e"
```

- [ ] **Step 2: Create `e2e/package.json`**

```json
{
  "name": "@repo/e2e",
  "version": "0.0.0",
  "type": "module",
  "private": true,
  "scripts": {
    "test:e2e": "playwright test",
    "test:e2e:ui": "playwright test --ui"
  }
}
```

- [ ] **Step 3: Install Playwright**

```bash
pnpm --filter @repo/e2e add -D @playwright/test
pnpm --filter @repo/e2e exec playwright install chromium
```

Expected: `@playwright/test` added; the Chromium browser is downloaded.

- [ ] **Step 4: Create `e2e/playwright.config.ts`**

```ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm --filter web dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
```

- [ ] **Step 5: Create the smoke test `e2e/tests/smoke.spec.ts`**

```ts
import { expect, test } from "@playwright/test";

test("home page loads", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Med Todo" })).toBeVisible();
});
```

- [ ] **Step 6: Create `e2e/.gitignore`**

```gitignore
node_modules
.turbo
playwright-report
test-results
```

- [ ] **Step 7: Create `e2e/README.md`**

```markdown
# @repo/e2e

Playwright end-to-end tests. `playwright.config.ts` boots the web app via its
`webServer`. Built to grow into full-stack runs (web + api + Postgres).

Run: `pnpm --filter @repo/e2e test:e2e` (first run: `pnpm --filter @repo/e2e exec playwright install`).
```

- [ ] **Step 8: Reinstall so pnpm picks up the new workspace package**

```bash
pnpm install
```

Expected: `@repo/e2e` is recognized as a workspace package.

- [ ] **Step 9: Run the smoke test**

```bash
pnpm --filter @repo/e2e test:e2e
```

Expected: Playwright boots the web dev server and the `home page loads` test passes (1 passed).

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "test(e2e): add @repo/e2e Playwright package with smoke test"
```

---

## Task 9: Root README quickstart and full-monorepo verification

**Files:**

- Replace: `README.md` (root)

- [ ] **Step 1: Replace the root `README.md`**

````markdown
# Med Todo

Turborepo monorepo for a todo app.

- `apps/web` — Vite + React + TypeScript + Tailwind v4 + shadcn/ui + React Router + TanStack Query
- `apps/api` — Fastify + Serverless Framework (offline + AWS-ready), Drizzle ORM + PostgreSQL, layer-first MVC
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
````

- Web: http://localhost:3000
- API (local Node server): http://localhost:3333/health
- API (serverless-offline): `pnpm --filter api dev:offline` → http://localhost:3001/health

## Common scripts

```bash
pnpm dev            # run web + api in dev (Turbo)
pnpm build          # build all
pnpm lint           # lint all
pnpm check-types    # type-check all
pnpm test           # unit/integration tests (api)
pnpm test:e2e       # Playwright E2E
pnpm --filter api db:generate   # generate Drizzle migrations
pnpm --filter api db:migrate    # apply Drizzle migrations
```

````

- [ ] **Step 2: Full monorepo verification (Postgres must be running)**

```bash
docker compose up -d
pnpm install
pnpm lint
pnpm check-types
pnpm build
pnpm test
pnpm test:e2e
````

Expected: every command succeeds — lint clean, types clean, all packages build, api tests pass (liveness + readiness), Playwright smoke passes.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "docs: add root README quickstart"
```

---

## Self-Review notes (spec coverage)

- Monorepo Turbo + pnpm, drop `docs`/`@repo/ui` → Task 1.
- Web: Vite + React + TS → Task 2; Tailwind v4 + shadcn → Task 3; React Router + TanStack Query → Task 4.
- API layer-first MVC (`config/plugins/routes/controllers/services/repositories/schemas/models/db`) → Tasks 5–6. (`schemas/` is intentionally created only when the first DTO is needed in the feature phase; the layer boundary is established by the directory conventions and the health chain. The empty `models/schema.ts` represents the `models` layer.)
- Fastify + Serverless (offline + AWS-ready), `@fastify/aws-lambda` → Task 7.
- Postgres (docker-compose) + Drizzle + drizzle-kit → Tasks 1, 6.
- Health chain proves `routes → controllers → services → repositories → db` → Tasks 5–6.
- Separate `@repo/e2e` Playwright package, full-stack-ready → Task 8.
- DX "setup in ~5 min": single bootstrap in README → Task 9.
- Deferred (not built): SSO/Zero Trust, CORS/rate-limit, OTel, auditoria, concurrency, all V0/V1/V2 features. Confirmed absent from tasks by design.

> Divergence from spec §4.5: the `.env.example` lives at `apps/api/.env.example` (where it is consumed) instead of repo root, since Postgres creds are baked into `docker-compose.yml`. README bootstrap reflects this.

# @repo/e2e

Playwright end-to-end tests. `playwright.config.ts` boots the web app via its
`webServer`. Built to grow into full-stack runs (web + api + Postgres).

Run: `pnpm --filter @repo/e2e test:e2e` (first run: `pnpm --filter @repo/e2e exec playwright install`).

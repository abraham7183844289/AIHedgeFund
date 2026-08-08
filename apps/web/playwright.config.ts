import { defineConfig } from "@playwright/test";

/**
 * CLAUDE.md section 21.3: "For user-visible changes, add or update a
 * Playwright test." Assumes both `pnpm dev` (this app) and apps/api's
 * `pnpm dev` are already running against a seeded database (`pnpm
 * db:seed`) -- deliberately no `webServer` auto-start here. apps/api
 * needs a real Postgres connection this config has no business owning,
 * and letting Playwright spawn a second Next.js instance risks a port
 * race against an already-running dev server rather than reusing it.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  // All specs share one already-running `next dev` process (see above) --
  // parallel workers race each other for that single Node process's CPU,
  // which under load manifests as spurious hydration-timing failures
  // (a client component's event handlers not yet attached when a test's
  // .fill()/.click() runs), not a real defect. Serial execution trades
  // suite wall-clock time for determinism, which matters more here.
  workers: 1,
  use: {
    baseURL: "http://localhost:3000",
  },
});

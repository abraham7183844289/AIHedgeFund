import { defineConfig } from "@playwright/test";

/**
 * CLAUDE.md section 21.3: "For user-visible changes, add or update a
 * Playwright test." Assumes apps/api is already running against a
 * seeded database (pnpm db:seed) at API_URL/DATABASE credentials
 * matching this app's .env.local -- this suite does not start apps/api
 * itself, since it needs a real Postgres connection this config has no
 * business owning.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:3000",
  },
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 30_000,
  },
});

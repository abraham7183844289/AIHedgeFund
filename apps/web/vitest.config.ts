import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/e2e/**", "tests/integration/**", "node_modules/**"],
    environment: "node",
    // This app's real coverage is typecheck + lint + the Playwright
    // suite (tests/e2e) -- there's no meaningful pure logic here yet to
    // unit test in isolation. `pnpm test` staying green with zero
    // vitest files (rather than failing) is intentional, not tests
    // silently disabled to force a pass.
    passWithNoTests: true,
  },
});

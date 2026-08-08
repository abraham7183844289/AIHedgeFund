import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Every function this app owns (position.ts, process-signal.ts) reads/writes real
    // Postgres, and main.ts's poll loop is exercised by the integration suite's
    // processNextPendingEvent calls -- there's no meaningful DB-free unit surface here
    // to test, unlike packages/paper-engine's pure functions. Real-Postgres integration
    // tests are the only test suite this app has, by design (CLAUDE.md section 21.2).
    passWithNoTests: true,
  },
});

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // publishDomainEvent and processNextPendingEvent both take a real Database
    // handle and are only meaningfully testable against real Postgres (claim
    // locking, transactional rollback) -- see tests/integration/outbox.test.ts.
    // No DB-free unit surface exists here, matching apps/worker-forward's
    // vitest.config.ts for the same reason (CLAUDE.md section 21.2).
    passWithNoTests: true,
  },
});

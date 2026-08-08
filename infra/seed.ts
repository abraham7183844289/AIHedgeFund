/**
 * CLAUDE.md section 6's expected `pnpm db:seed` command. Inserts a small,
 * fixed set of realistic development fixture data -- one organisation,
 * one member, one campaign, one strategy with an attached SDL and Pine
 * revision -- so `pnpm dev` has something real to show without any
 * fabricated data baked into application code (CLAUDE_CODE_BUILD_
 * PROMPT.md: "Do not use fake data outside tests and explicit
 * development fixtures"; this file *is* that explicit fixture).
 *
 * Deterministic fixed UUIDs (not createId()) so re-running this script
 * is idempotent -- every insert uses onConflictDoNothing rather than
 * erroring on a second run.
 */
import { exampleStrategyDefinition } from "@arf-os/contracts";
import { createDatabase, schema } from "@arf-os/db";
import { createStrategy, createStrategyVersion } from "@arf-os/db";
import { createPineRevision, deriveManifestFromDefinition, generatePineBoilerplate } from "@arf-os/pine";
import { approvePromptVersion } from "@arf-os/agent-runtime";
import { eq } from "drizzle-orm";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required to seed the database.");
}

// Fixed but UUIDv7-shaped (version nibble 7, variant nibble in 8-b) --
// @arf-os/contracts' idSchema uses zod's .uuid(), which rejects the
// all-zeros nil UUID as not a genuine UUID version.
const ORG_ID = "018f4b3a-6e3a-7c4e-9b1a-100000000001";
const USER_ID = "018f4b3a-6e3a-7c4e-9b1a-100000000002";
const MEMBERSHIP_ID = "018f4b3a-6e3a-7c4e-9b1a-100000000003";
const CAMPAIGN_ID = "018f4b3a-6e3a-7c4e-9b1a-100000000004";
const CLERK_USER_ID = "dev_user";
const IDEA_SCOUT_PROMPT_VERSION_ID = "018f4b3a-6e3a-7c4e-9b1a-100000000006";
const BENCHMARK_SUITE_ID = "018f4b3a-6e3a-7c4e-9b1a-100000000007";
const BENCHMARK_TASK_HIDDEN_ID = "018f4b3a-6e3a-7c4e-9b1a-100000000008";
const BENCHMARK_TASK_VISIBLE_ID = "018f4b3a-6e3a-7c4e-9b1a-100000000009";

const { db } = createDatabase(DATABASE_URL);

await db.insert(schema.organisations).values({ id: ORG_ID, name: "Dev Fixture Org", clerkOrgId: "dev_org" }).onConflictDoNothing();
await db.insert(schema.users).values({ id: USER_ID, clerkUserId: CLERK_USER_ID, email: "dev@example.com" }).onConflictDoNothing();
await db
  .insert(schema.memberships)
  .values({ id: MEMBERSHIP_ID, organisationId: ORG_ID, userId: USER_ID, role: "ADMIN" })
  .onConflictDoNothing();
await db
  .insert(schema.campaigns)
  .values({
    id: CAMPAIGN_ID,
    organisationId: ORG_ID,
    name: "BTC Perpetual Research",
    brief: "Explore systematic edges on BTC perpetual futures.",
    allowedMarkets: ["crypto_perp"],
    allowedSymbols: ["BYBIT:BTCUSDT.P"],
    allowedTimeframes: ["60", "240"],
    budgetUsd: "500.00",
    approvalPolicyVersion: "v1",
  })
  .onConflictDoNothing();

const [existingStrategy] = await db.select().from(schema.strategies).where(eq(schema.strategies.campaignId, CAMPAIGN_ID)).limit(1);

if (existingStrategy) {
  console.log(`Seed data already present (strategy ${existingStrategy.id}). Nothing to do.`);
} else {
  const { id: strategyId } = await createStrategy(db, {
    organisationId: ORG_ID,
    campaignId: CAMPAIGN_ID,
    name: exampleStrategyDefinition.strategy.name,
  });
  const { id: strategyVersionId } = await createStrategyVersion(db, {
    strategyId,
    definitionHash: "sha256:seed-definition",
    changeReason: "initial seeded version",
  });
  await db.insert(schema.strategyDefinitions).values({
    id: "018f4b3a-6e3a-7c4e-9b1a-100000000005",
    strategyVersionId,
    sdl: exampleStrategyDefinition,
    sdlHash: "sha256:seed-sdl",
  });

  const manifest = deriveManifestFromDefinition(exampleStrategyDefinition, {
    title: exampleStrategyDefinition.strategy.name,
    shortTitle: "ARF",
    initialCapital: 10000,
    currency: "USD",
    segment: { startDate: "2018-01-01T00:00:00Z", endDate: "2099-01-01T00:00:00Z" },
  });
  const declaredIdentity = "sha256:seed-definition";
  const source = generatePineBoilerplate({ definition: exampleStrategyDefinition, manifest, sourceHash: declaredIdentity });
  await createPineRevision(db, {
    strategyVersionId,
    source,
    manifest,
    sourceObjectKey: `pine/${strategyVersionId}/v1.pine`,
    declaredIdentity,
  });

  console.log(`Seeded strategy ${strategyId} (version ${strategyVersionId}).`);
}

// Phase 16's Practice Arena needs something real to show without any
// live model provider (@arf-os/agent-runtime's README): one APPROVED
// "champion" prompt so the scorecard/promotion screens have a baseline to
// compare a challenger against, and one benchmark suite with a hidden and
// a visible task so both empty states are exercisable from a fresh seed.
await db
  .insert(schema.promptVersions)
  .values({
    id: IDEA_SCOUT_PROMPT_VERSION_ID,
    role: "IDEA_SCOUT",
    semanticVersion: "1.0.0",
    contentHash: "sha256:seed-idea-scout-prompt-v1",
    promptText: "You are the Idea Scout. Separate falsifiable ideas from marketing claims.",
    status: "APPROVED",
    approvedByUserId: USER_ID,
    approvedAt: new Date(),
  })
  .onConflictDoNothing();
await approvePromptVersion(db, IDEA_SCOUT_PROMPT_VERSION_ID, USER_ID);

await db
  .insert(schema.benchmarkSuites)
  .values({
    id: BENCHMARK_SUITE_ID,
    role: "IDEA_SCOUT",
    name: "Falsifiability triage",
    description: "Spec section 10.3's Idea Scout benchmark: separate falsifiable ideas from marketing claims.",
  })
  .onConflictDoNothing();
await db
  .insert(schema.benchmarkTasks)
  .values([
    {
      id: BENCHMARK_TASK_HIDDEN_ID,
      benchmarkSuiteId: BENCHMARK_SUITE_ID,
      name: "Extract the falsifiable claim (hidden)",
      taskInput: { prompt: "This idea claims BTC funding rate mean-reverts within 8 hours whenever it exceeds 0.1%. Extract the falsifiable claim and its test window." },
      expectedOutput: { falsifiableClaim: "BTC funding rate mean-reverts within 8h when it exceeds 0.1%", testWindowHours: 8 },
      isHidden: true,
    },
    {
      id: BENCHMARK_TASK_VISIBLE_ID,
      benchmarkSuiteId: BENCHMARK_SUITE_ID,
      name: "Identify unavailable data (visible)",
      taskInput: { prompt: "This idea requires tick-level order book depth from 2015. Flag whether the required data is realistically available." },
      expectedOutput: { dataAvailable: false, reason: "Tick-level order book depth from 2015 is not available from standard historical data providers." },
      isHidden: false,
    },
  ])
  .onConflictDoNothing();

console.log("\nFor apps/web/.env.local:");
console.log(`ARF_DEV_USER_TOKEN=${CLERK_USER_ID}`);
console.log(`ARF_DEV_ORGANISATION_ID=${ORG_ID}`);

process.exit(0);

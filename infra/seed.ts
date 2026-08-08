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
import { and, desc, eq } from "drizzle-orm";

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
const STRATEGY_1_BACKTEST_RUN_ID = "018f4b3a-6e3a-7c4e-9b1a-10000000000a";
const STRATEGY_1_TRANSITION_ID = "018f4b3a-6e3a-7c4e-9b1a-10000000000b";
const STRATEGY_2_SDL_ID = "018f4b3a-6e3a-7c4e-9b1a-10000000000c";
const STRATEGY_2_BACKTEST_RUN_ID = "018f4b3a-6e3a-7c4e-9b1a-10000000000d";
const STRATEGY_2_TRANSITION_ID = "018f4b3a-6e3a-7c4e-9b1a-10000000000e";
const STRATEGY_2_POLICY_VERSION_ID = "018f4b3a-6e3a-7c4e-9b1a-10000000000f";
const STRATEGY_1_POLICY_VERSION_ID = "018f4b3a-6e3a-7c4e-9b1a-100000000010";
const STRATEGY_1_EQUITY_POINT_IDS = [
  "018f4b3a-6e3a-7c4e-9b1a-100000000011",
  "018f4b3a-6e3a-7c4e-9b1a-100000000012",
  "018f4b3a-6e3a-7c4e-9b1a-100000000013",
  "018f4b3a-6e3a-7c4e-9b1a-100000000014",
];
const STRATEGY_2_EQUITY_POINT_IDS = [
  "018f4b3a-6e3a-7c4e-9b1a-100000000015",
  "018f4b3a-6e3a-7c4e-9b1a-100000000016",
  "018f4b3a-6e3a-7c4e-9b1a-100000000017",
  "018f4b3a-6e3a-7c4e-9b1a-100000000018",
];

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

const [existingStrategy] = await db
  .select()
  .from(schema.strategies)
  .where(and(eq(schema.strategies.campaignId, CAMPAIGN_ID), eq(schema.strategies.name, exampleStrategyDefinition.strategy.name)))
  .limit(1);

let strategy1VersionId: string;

if (existingStrategy) {
  console.log(`Seed data already present (strategy ${existingStrategy.id}). Nothing to do.`);
  const [latestVersion] = await db
    .select({ id: schema.strategyVersions.id })
    .from(schema.strategyVersions)
    .where(eq(schema.strategyVersions.strategyId, existingStrategy.id))
    .orderBy(desc(schema.strategyVersions.versionNumber))
    .limit(1);
  strategy1VersionId = latestVersion!.id;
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
  strategy1VersionId = strategyVersionId;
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

// Phase 17's Portfolio Research needs 2+ PAPER_APPROVED strategies with a
// completed backtest run to compute a real correlation/concentration
// snapshot from. A second, deliberately different-parameter strategy
// keeps this idempotent the same way the first one is: fixed IDs,
// onConflictDoNothing, existence-checked before creating.
const SECOND_STRATEGY_NAME = "EMA Trend Continuation (Fast)";
const [existingSecondStrategy] = await db
  .select()
  .from(schema.strategies)
  .where(and(eq(schema.strategies.campaignId, CAMPAIGN_ID), eq(schema.strategies.name, SECOND_STRATEGY_NAME)))
  .limit(1);

let strategy2VersionId: string;
if (existingSecondStrategy) {
  const [latestVersion] = await db
    .select({ id: schema.strategyVersions.id })
    .from(schema.strategyVersions)
    .where(eq(schema.strategyVersions.strategyId, existingSecondStrategy.id))
    .limit(1);
  strategy2VersionId = latestVersion!.id;
} else {
  const { id: strategy2Id } = await createStrategy(db, { organisationId: ORG_ID, campaignId: CAMPAIGN_ID, name: SECOND_STRATEGY_NAME });
  const { id: strategyVersionId } = await createStrategyVersion(db, {
    strategyId: strategy2Id,
    definitionHash: "sha256:seed-definition-2",
    changeReason: "initial seeded version",
  });
  strategy2VersionId = strategyVersionId;
  const secondDefinition = { ...exampleStrategyDefinition, strategy: { ...exampleStrategyDefinition.strategy, name: SECOND_STRATEGY_NAME } };
  await db.insert(schema.strategyDefinitions).values({ id: STRATEGY_2_SDL_ID, strategyVersionId, sdl: secondDefinition, sdlHash: "sha256:seed-sdl-2" });
  console.log(`Seeded second strategy ${strategy2Id} (version ${strategyVersionId}).`);
}

// Each strategy gets one completed backtest run with a distinct equity
// curve (deterministic, hand-picked so packages/metrics' correlation
// calculation produces a real, non-degenerate number rather than a wall
// of NaN/insufficient-data on a fresh seed) plus a PAPER_APPROVED
// workflow_transitions row -- the real lifecycle gate apps/api's
// forward-deployments and portfolio routes both check.
async function seedBacktestAndApproval(strategyVersionId: string, backtestRunId: string, transitionId: string, policyVersionId: string, equityPointIds: string[], equityValues: number[]) {
  await db
    .insert(schema.backtestRuns)
    .values({
      id: backtestRunId,
      strategyVersionId,
      runnerType: "reference",
      runnerVersion: "1.0.0",
      datasetVersionId: "standard-fixture-v1",
      symbolId: "BYBIT:BTCUSDT.P",
      timeframe: "60",
      parameterSetId: "seed-default",
      costModel: { commissionType: "percent", commissionValue: 0.05, slippageTicks: 2 },
      executionModel: { fillModel: "next-bar-open" },
      status: "SUCCEEDED",
      sourceHash: `sha256:${strategyVersionId}`,
      environmentHash: "sha256:seed-env",
      artefactPrefix: `runs/${strategyVersionId}`,
    })
    .onConflictDoNothing();
  await db
    .insert(schema.equityPoints)
    .values(
      equityValues.map((equity, index) => ({
        id: equityPointIds[index]!,
        backtestRunId,
        barTime: new Date(Date.UTC(2024, 0, index + 1)),
        equityValue: equity.toFixed(8),
      })),
    )
    .onConflictDoNothing();
  // workflow_transitions has an UPDATE-blocking RULE (packages/db migration
  // 0003+), and Postgres rejects ON CONFLICT on any table with a rule --
  // so this checks existence first instead of relying on onConflictDoNothing.
  const [existingTransition] = await db
    .select({ id: schema.workflowTransitions.id })
    .from(schema.workflowTransitions)
    .where(and(eq(schema.workflowTransitions.strategyVersionId, strategyVersionId), eq(schema.workflowTransitions.toState, "PAPER_APPROVED")))
    .limit(1);
  if (!existingTransition) {
    await db.insert(schema.workflowTransitions).values({
      id: transitionId,
      strategyVersionId,
      fromState: "PAPER_APPROVAL_REVIEW",
      toState: "PAPER_APPROVED",
      decision: "APPROVE",
      reasonCodes: ["SEEDED_FOR_PORTFOLIO_RESEARCH"],
      freeTextSummary: "Seeded directly so the Portfolio Research screen has real PAPER_APPROVED candidates from a fresh pnpm db:seed.",
      policyVersion: policyVersionId,
      actorType: "HUMAN",
      actorId: "dev-seed",
      humanOverride: false,
    });
  }
}

await seedBacktestAndApproval(strategy1VersionId, STRATEGY_1_BACKTEST_RUN_ID, STRATEGY_1_TRANSITION_ID, STRATEGY_1_POLICY_VERSION_ID, STRATEGY_1_EQUITY_POINT_IDS, [10000, 10800, 11200, 10500]);
await seedBacktestAndApproval(strategy2VersionId, STRATEGY_2_BACKTEST_RUN_ID, STRATEGY_2_TRANSITION_ID, STRATEGY_2_POLICY_VERSION_ID, STRATEGY_2_EQUITY_POINT_IDS, [10000, 9700, 10100, 10900]);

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

import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, createStrategy, createStrategyVersion, type Database, schema } from "@arf-os/db";
import { transition } from "../../src/transition.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("workflow.transition (requires a live DATABASE_URL)", () => {
  let db: Database;
  const orgIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.id, id));
    }
  });

  async function seedVersion() {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    orgIdsToClean.push(orgId);

    await db
      .insert(schema.organisations)
      .values({ id: orgId, name: "Workflow Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Workflow Test Campaign",
      brief: "Testing the workflow engine",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BTCUSDT"],
      allowedTimeframes: ["1h"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const { id: strategyId } = await createStrategy(db, { organisationId: orgId, campaignId, name: "Test Strategy" });
    const version = await createStrategyVersion(db, {
      strategyId,
      definitionHash: "sha256:v1",
      changeReason: "initial version",
    });
    return { orgId, strategyId, strategyVersionId: version.id };
  }

  it("a permitted transition succeeds and writes a workflow_transitions row", async () => {
    const { strategyVersionId } = await seedVersion();

    const result = await transition(db, {
      strategyVersionId,
      from: "CAMPAIGN_BACKLOG",
      to: "IDEA_RESEARCH",
      actor: { type: "AGENT", id: "idea-scout-1", role: "IDEA_SCOUT" },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected success");

    const rows = await db
      .select()
      .from(schema.workflowTransitions)
      .where(eq(schema.workflowTransitions.id, result.transitionId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.fromState).toBe("CAMPAIGN_BACKLOG");
    expect(rows[0]?.toState).toBe("IDEA_RESEARCH");
  });

  it("skipping the funnel is rejected as TRANSITION_NOT_ALLOWED", async () => {
    const { strategyVersionId } = await seedVersion();

    const result = await transition(db, {
      strategyVersionId,
      from: "CAMPAIGN_BACKLOG",
      to: "PAPER_APPROVED",
      actor: { type: "USER", id: "user_1", role: "HUMAN" },
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected rejection");
    expect(result.reasonCodes).toContain("TRANSITION_NOT_ALLOWED");
  });

  it("wrong role is rejected as ROLE_NOT_AUTHORISED", async () => {
    const { strategyVersionId } = await seedVersion();

    const result = await transition(db, {
      strategyVersionId,
      from: "IDEA_RESEARCH",
      to: "HYPOTHESIS_DRAFT",
      actor: { type: "AGENT", id: "wrong-agent", role: "PINE_ENGINEER" },
      evidenceIds: [crypto.randomUUID()],
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected rejection");
    expect(result.reasonCodes).toContain("ROLE_NOT_AUTHORISED");
  });

  it("missing evidence is rejected as INSUFFICIENT_EVIDENCE", async () => {
    const { strategyVersionId } = await seedVersion();

    const result = await transition(db, {
      strategyVersionId,
      from: "IDEA_RESEARCH",
      to: "HYPOTHESIS_DRAFT",
      actor: { type: "AGENT", id: "idea-scout-1", role: "IDEA_SCOUT" },
      evidenceIds: [],
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected rejection");
    expect(result.reasonCodes).toContain("INSUFFICIENT_EVIDENCE");
  });

  it("PAPER_APPROVAL_REVIEW -> PAPER_APPROVED hard-fails on missing, then failed, parity — and succeeds once parity passes", async () => {
    const { strategyVersionId } = await seedVersion();
    const judge = { type: "USER" as const, id: "user_judge", role: "STRATEGY_JUDGE" as const };
    const evidenceIds = [crypto.randomUUID()];

    const missing = await transition(db, {
      strategyVersionId,
      from: "PAPER_APPROVAL_REVIEW",
      to: "PAPER_APPROVED",
      actor: judge,
      evidenceIds,
    });
    expect(missing.ok).toBe(false);
    if (missing.ok) throw new Error("expected rejection");
    expect(missing.reasonCodes).toContain("PARITY_REPORT_MISSING");

    await db.insert(schema.parityReports).values({
      id: createId<"ParityReportId">(),
      strategyVersionId,
      status: "FAIL",
      toleranceVersion: "default-parity-v1",
      closedTradeCountLocal: 10,
      netProfitLocal: "-500.00",
    });

    const failed = await transition(db, {
      strategyVersionId,
      from: "PAPER_APPROVAL_REVIEW",
      to: "PAPER_APPROVED",
      actor: judge,
      evidenceIds,
    });
    expect(failed.ok).toBe(false);
    if (failed.ok) throw new Error("expected rejection");
    expect(failed.reasonCodes).toContain("PARITY_FAILED");

    await db.insert(schema.parityReports).values({
      id: createId<"ParityReportId">(),
      strategyVersionId,
      status: "PASS",
      toleranceVersion: "default-parity-v1",
      closedTradeCountLocal: 12,
      netProfitLocal: "300.00",
    });

    const passed = await transition(db, {
      strategyVersionId,
      from: "PAPER_APPROVAL_REVIEW",
      to: "PAPER_APPROVED",
      actor: judge,
      evidenceIds,
    });
    expect(passed.ok).toBe(true);
  });

  it("is idempotent: repeating a successful transition returns the same transitionId without a duplicate row", async () => {
    const { strategyVersionId } = await seedVersion();

    const first = await transition(db, {
      strategyVersionId,
      from: "CAMPAIGN_BACKLOG",
      to: "IDEA_RESEARCH",
      actor: { type: "AGENT", id: "orchestrator", role: null },
    });
    expect(first.ok).toBe(true);

    const second = await transition(db, {
      strategyVersionId,
      from: "CAMPAIGN_BACKLOG",
      to: "IDEA_RESEARCH",
      actor: { type: "AGENT", id: "orchestrator", role: null },
    });
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) throw new Error("expected both to succeed");
    expect(second.transitionId).toBe(first.transitionId);

    const rows = await db
      .select()
      .from(schema.workflowTransitions)
      .where(
        and(
          eq(schema.workflowTransitions.strategyVersionId, strategyVersionId),
          eq(schema.workflowTransitions.fromState, "CAMPAIGN_BACKLOG"),
          eq(schema.workflowTransitions.toState, "IDEA_RESEARCH"),
        ),
      );
    expect(rows).toHaveLength(1);
  });
});

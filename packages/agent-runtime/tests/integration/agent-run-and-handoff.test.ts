import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, schema, type Database } from "@arf-os/db";
import { createPromptVersion, approvePromptVersion } from "../../src/prompts.js";
import { recordAgentRun } from "../../src/agent-run.js";
import { createHandoff } from "../../src/handoff.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("agent-run and handoff storage (requires a live DATABASE_URL)", () => {
  let db: Database;
  const orgIdsToClean: string[] = [];
  // prompt_versions has no organisation scoping, so it isn't removed by
  // the organisation cascade-delete below -- cleaned up explicitly,
  // after the org (whose cascade removes any agent_runs still
  // referencing it), so the delete never races an FK still pointing at it.
  const promptVersionIdsToClean: string[] = [];

  beforeAll(() => {
    ({ db } = createDatabase(DATABASE_URL!));
  });

  afterEach(async () => {
    while (orgIdsToClean.length > 0) {
      const id = orgIdsToClean.pop()!;
      await db.delete(schema.organisations).where(eq(schema.organisations.id, id));
    }
    while (promptVersionIdsToClean.length > 0) {
      const id = promptVersionIdsToClean.pop()!;
      await db.delete(schema.promptVersions).where(eq(schema.promptVersions.id, id));
    }
  });

  async function seedTask() {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "Agent Runtime Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Agent Runtime Test Campaign",
      brief: "Testing agent-run and handoff storage",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BTCUSDT"],
      allowedTimeframes: ["1h"],
      budgetUsd: "100.00",
      approvalPolicyVersion: "v1",
    });
    const researchTaskId = createId<"ResearchTaskId">();
    await db.insert(schema.researchTasks).values({
      id: researchTaskId,
      campaignId,
      role: "IDEA_SCOUT",
      status: "RUNNING",
      title: "Scout new ideas",
    });

    const { id: promptVersionId } = await createPromptVersion(db, {
      role: "IDEA_SCOUT",
      semanticVersion: "1.0.0",
      promptText: "You are the Idea Scout.",
    });
    await approvePromptVersion(db, promptVersionId, createId<"UserId">());
    promptVersionIdsToClean.push(promptVersionId);

    return { campaignId, researchTaskId, promptVersionId };
  }

  it("recordAgentRun persists the safe summary fields, not raw provider bytes", async () => {
    const { researchTaskId, promptVersionId } = await seedTask();

    const { id } = await recordAgentRun(db, {
      researchTaskId,
      role: "IDEA_SCOUT",
      promptVersionId,
      status: "COMPLETE",
      summary: "Found a funding-rate mean-reversion idea.",
      assumptions: ["funding data is reliable"],
      confidence: 0.72,
      costUsd: 0.0123,
      tokensUsed: 842,
      rawProviderOutputObjectKey: "s3://bucket/raw/agent-run-1.json",
    });

    const [row] = await db.select().from(schema.agentRuns).where(eq(schema.agentRuns.id, id));
    expect(row?.status).toBe("COMPLETE");
    expect(row?.summary).toBe("Found a funding-rate mean-reversion idea.");
    expect(row?.confidence).toBe("0.720");
    expect(row?.costUsd).toBe("0.0123");
    expect(row?.tokensUsed).toBe(842);
    expect(row?.rawProviderOutputObjectKey).toBe("s3://bucket/raw/agent-run-1.json");
  });

  it("createHandoff persists a role-to-role record without touching workflow state", async () => {
    const { campaignId, researchTaskId, promptVersionId } = await seedTask();
    const { id: agentRunId } = await recordAgentRun(db, {
      researchTaskId,
      role: "IDEA_SCOUT",
      promptVersionId,
      status: "COMPLETE",
      summary: "Idea produced.",
      costUsd: 0.01,
      tokensUsed: 500,
    });

    const { id } = await createHandoff(db, {
      campaignId,
      fromAgentRole: "IDEA_SCOUT",
      fromAgentRunId: agentRunId,
      promptVersionId,
      toRole: "STRATEGY_ARCHITECT",
      researchTaskId,
      status: "COMPLETE",
      summary: "Handing off idea card for strategy design.",
      requestedAction: "Draft a strategy from this idea.",
    });

    const [row] = await db.select().from(schema.handoffs).where(eq(schema.handoffs.id, id));
    expect(row?.fromAgentRole).toBe("IDEA_SCOUT");
    expect(row?.toRole).toBe("STRATEGY_ARCHITECT");
    expect(row?.requestedAction).toBe("Draft a strategy from this idea.");
  });

  it("the database itself rejects UPDATE against agent_runs (RULE, not just app convention)", async () => {
    const { researchTaskId, promptVersionId } = await seedTask();
    const { id } = await recordAgentRun(db, {
      researchTaskId,
      role: "IDEA_SCOUT",
      promptVersionId,
      status: "COMPLETE",
      summary: "original summary",
      costUsd: 0.01,
      tokensUsed: 500,
    });

    await db.execute(sql`UPDATE agent_runs SET summary = 'tampered' WHERE id = ${id}`);

    const [row] = await db.select().from(schema.agentRuns).where(eq(schema.agentRuns.id, id));
    expect(row?.summary).toBe("original summary");
  });

  it("the database itself rejects UPDATE against handoffs (RULE, not just app convention)", async () => {
    const { campaignId, researchTaskId, promptVersionId } = await seedTask();
    const { id: agentRunId } = await recordAgentRun(db, {
      researchTaskId,
      role: "IDEA_SCOUT",
      promptVersionId,
      status: "COMPLETE",
      summary: "Idea produced.",
      costUsd: 0.01,
      tokensUsed: 500,
    });
    const { id } = await createHandoff(db, {
      campaignId,
      fromAgentRole: "IDEA_SCOUT",
      fromAgentRunId: agentRunId,
      promptVersionId,
      toRole: "STRATEGY_ARCHITECT",
      researchTaskId,
      status: "COMPLETE",
      summary: "original summary",
      requestedAction: "Draft a strategy from this idea.",
    });

    await db.execute(sql`UPDATE handoffs SET summary = 'tampered' WHERE id = ${id}`);

    const [row] = await db.select().from(schema.handoffs).where(eq(schema.handoffs.id, id));
    expect(row?.summary).toBe("original summary");
  });
});

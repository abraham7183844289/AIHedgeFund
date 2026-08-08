import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createId } from "@arf-os/contracts";
import { createDatabase, schema, type Database } from "@arf-os/db";
import { approvePromptVersion, createPromptVersion } from "../../src/prompts.js";
import { FixtureModelProvider } from "../../src/fixture-provider.js";
import { runStructuredGeneration } from "../../src/output-validation.js";
import { recordAgentRun } from "../../src/agent-run.js";
import { createIdeaCard, IdeaCardContentSchema } from "../../src/idea-card.js";
import { createHandoff } from "../../src/handoff.js";

const DATABASE_URL = process.env.DATABASE_URL;

/**
 * The build prompt's named minimal path, demonstrated end to end: create an
 * Idea Card through the IDEA_SCOUT role using a deterministic fixture
 * provider, validate its output, store the agent run, the idea card
 * artefact, and a handoff to STRATEGY_ARCHITECT.
 */
describe.skipIf(!DATABASE_URL)("IDEA_SCOUT minimal path (requires a live DATABASE_URL)", () => {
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

  it("scouts an idea, validates it, and stores the run, idea card, and handoff", async () => {
    const orgId = createId<"OrganisationId">();
    const campaignId = createId<"CampaignId">();
    orgIdsToClean.push(orgId);

    await db.insert(schema.organisations).values({ id: orgId, name: "Idea Scout Test Org", clerkOrgId: `clerk_org_${orgId}` });
    await db.insert(schema.campaigns).values({
      id: campaignId,
      organisationId: orgId,
      name: "Idea Scout Test Campaign",
      brief: "Find a novel BTC perpetual futures edge",
      allowedMarkets: ["crypto"],
      allowedSymbols: ["BYBIT:BTCUSDT.P"],
      allowedTimeframes: ["240"],
      budgetUsd: "50.00",
      approvalPolicyVersion: "v1",
    });
    const researchTaskId = createId<"ResearchTaskId">();
    await db.insert(schema.researchTasks).values({
      id: researchTaskId,
      campaignId,
      role: "IDEA_SCOUT",
      status: "RUNNING",
      title: "Scout a funding-rate idea",
    });

    const { id: promptVersionId } = await createPromptVersion(db, {
      role: "IDEA_SCOUT",
      semanticVersion: "1.0.0",
      promptText: "You are the Idea Scout. Produce one Idea Card as JSON.",
    });
    await approvePromptVersion(db, promptVersionId, createId<"UserId">());
    promptVersionIdsToClean.push(promptVersionId);

    const ideaContent = {
      title: "Funding-rate mean reversion on BTC perpetuals",
      hypothesis: "Extreme positive funding rates precede short-term downward mean reversion.",
      sourceSummary: "Public exchange funding-rate history and prior literature on perp basis trades.",
      sourceLinks: [{ title: "Bybit funding rate history", url: "https://www.bybit.com/en/announcement-info/fund-rate/" }],
      marketMechanism: "Overcrowded leveraged longs pay a funding premium that tends to unwind.",
      expectedDirection: "SHORT",
      targetAssets: ["BYBIT:BTCUSDT.P"],
      targetTimeframes: ["240"],
      expectedRegime: "High-leverage, trending-up markets with elevated funding",
      failureRegime: "Low-volatility chop with near-zero funding",
      requiredInputs: ["funding_rate_history"],
      pineFeasibility: "Funding rate needs an external data workaround in Pine v6.",
      expectedTradeFrequency: "2-5 trades per month",
      cheapestFalsificationTest: "Backtest a simple funding-rate threshold rule on 2 years of BTC data first.",
      noveltyScore: 0.4,
      evidenceStrength: "Moderate — public literature exists but internal replication is untested.",
      similarInternalStrategies: [],
      risks: ["Funding data availability inside the runner is unconfirmed."],
      recommendation: "RESEARCH",
    };

    const provider = new FixtureModelProvider([ideaContent], { costUsd: 0.0087, tokensUsed: 1204 });
    const generation = await runStructuredGeneration(provider, IdeaCardContentSchema, {
      role: "IDEA_SCOUT",
      promptText: "You are the Idea Scout. Produce one Idea Card as JSON.",
      input: { campaignBrief: "Find a novel BTC perpetual futures edge" },
    });

    expect(generation.status).toBe("COMPLETE");
    if (generation.status !== "COMPLETE" || !generation.output) throw new Error("expected a validated idea card");

    const { id: agentRunId } = await recordAgentRun(db, {
      researchTaskId,
      role: "IDEA_SCOUT",
      promptVersionId,
      status: "COMPLETE",
      payload: generation.output,
      summary: generation.output.title,
      costUsd: generation.costUsd,
      tokensUsed: generation.tokensUsed,
    });

    const { id: ideaCardId } = await createIdeaCard(db, {
      ...generation.output,
      campaignId,
      createdByAgentRunId: agentRunId,
    });

    const { id: handoffId } = await createHandoff(db, {
      campaignId,
      fromAgentRole: "IDEA_SCOUT",
      fromAgentRunId: agentRunId,
      promptVersionId,
      toRole: "STRATEGY_ARCHITECT",
      researchTaskId,
      status: "COMPLETE",
      summary: `Idea Card ready: ${generation.output.title}`,
      artefactIds: [ideaCardId],
      requestedAction: "Design a strategy from this idea card.",
    });

    const [runRow] = await db.select().from(schema.agentRuns).where(eq(schema.agentRuns.id, agentRunId));
    expect(runRow?.status).toBe("COMPLETE");
    expect(runRow?.costUsd).toBe("0.0087");

    const [ideaRow] = await db.select().from(schema.ideaCards).where(eq(schema.ideaCards.id, ideaCardId));
    expect(ideaRow?.title).toBe("Funding-rate mean reversion on BTC perpetuals");
    expect(ideaRow?.recommendation).toBe("RESEARCH");
    expect(ideaRow?.createdByAgentRunId).toBe(agentRunId);

    const [handoffRow] = await db.select().from(schema.handoffs).where(eq(schema.handoffs.id, handoffId));
    expect(handoffRow?.toRole).toBe("STRATEGY_ARCHITECT");
    expect(handoffRow?.artefactIds).toEqual([ideaCardId]);
  });
});

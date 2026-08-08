import type { Database } from "@arf-os/db";
import { ideaCards } from "@arf-os/db";
import { createId } from "@arf-os/contracts";
import { IdeaCardSchema } from "@arf-os/contracts";
import type { z } from "zod";

/**
 * The Idea Scout lane's produced artefact (spec section 7.2), persisted
 * form of @arf-os/contracts' IdeaCardSchema. Takes only the
 * model-generated content fields — ids/campaignId/createdAt are attached
 * here, not requested from the model, since an LLM has no way to know its
 * own future database identity.
 */
export const IdeaCardContentSchema = IdeaCardSchema.omit({
  schemaVersion: true,
  ideaCardId: true,
  campaignId: true,
  createdByAgentRunId: true,
  createdAt: true,
});
export type IdeaCardContent = z.infer<typeof IdeaCardContentSchema>;

export interface CreateIdeaCardInput extends IdeaCardContent {
  campaignId: string;
  createdByAgentRunId?: string | null;
}

export async function createIdeaCard(db: Database, input: CreateIdeaCardInput): Promise<{ id: string }> {
  const id = createId<"IdeaCardId">();
  await db.insert(ideaCards).values({
    id,
    campaignId: input.campaignId,
    createdByAgentRunId: input.createdByAgentRunId ?? null,
    title: input.title,
    hypothesis: input.hypothesis,
    sourceSummary: input.sourceSummary,
    sourceLinks: input.sourceLinks,
    marketMechanism: input.marketMechanism,
    expectedDirection: input.expectedDirection,
    targetAssets: input.targetAssets,
    targetTimeframes: input.targetTimeframes,
    expectedRegime: input.expectedRegime,
    failureRegime: input.failureRegime,
    requiredInputs: input.requiredInputs,
    pineFeasibility: input.pineFeasibility,
    expectedTradeFrequency: input.expectedTradeFrequency,
    cheapestFalsificationTest: input.cheapestFalsificationTest,
    noveltyScore: input.noveltyScore.toFixed(2),
    evidenceStrength: input.evidenceStrength,
    similarInternalStrategies: input.similarInternalStrategies,
    risks: input.risks,
    recommendation: input.recommendation,
  });
  return { id };
}

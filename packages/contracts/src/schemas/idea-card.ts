import { z } from "zod";
import { CampaignIdSchema, IdeaCardIdSchema, AgentRunIdSchema } from "../ids.js";

export const IDEA_CARD_SCHEMA_VERSION = "1.0.0";

/**
 * The Idea Scout lane's required output (spec section 7.2, lines 458-479):
 * a prose field list, not a JSON example, so this is designed from that
 * list rather than a verbatim spec extraction — same provenance category
 * as AgentTask/AgentOutput from Phase 1. `expectedDirection` and
 * `recommendation` are the only two fields the spec gives as closed sets
 * (recommendation explicitly: RESEARCH/PARK/REJECT); everything else is
 * free text or an array of free text, since the spec doesn't constrain
 * their shape further.
 */
export const IdeaCardExpectedDirectionSchema = z.enum(["LONG", "SHORT", "BOTH"]);
export type IdeaCardExpectedDirection = z.infer<typeof IdeaCardExpectedDirectionSchema>;

export const IdeaCardRecommendationSchema = z.enum(["RESEARCH", "PARK", "REJECT"]);
export type IdeaCardRecommendation = z.infer<typeof IdeaCardRecommendationSchema>;

export const IdeaCardSchema = z.object({
  schemaVersion: z.literal(IDEA_CARD_SCHEMA_VERSION),
  ideaCardId: IdeaCardIdSchema,
  campaignId: CampaignIdSchema,
  createdByAgentRunId: AgentRunIdSchema.nullable(),
  title: z.string().min(1),
  hypothesis: z.string().min(1),
  sourceSummary: z.string().min(1),
  sourceLinks: z.array(
    z.object({
      title: z.string().min(1),
      url: z.string().url(),
      licence: z.string().optional(),
    }),
  ),
  marketMechanism: z.string().min(1),
  expectedDirection: IdeaCardExpectedDirectionSchema,
  targetAssets: z.array(z.string().min(1)).min(1),
  targetTimeframes: z.array(z.string().min(1)).min(1),
  expectedRegime: z.string().min(1),
  failureRegime: z.string().min(1),
  requiredInputs: z.array(z.string()),
  pineFeasibility: z.string().min(1),
  expectedTradeFrequency: z.string().min(1),
  cheapestFalsificationTest: z.string().min(1),
  noveltyScore: z.number().min(0).max(1),
  evidenceStrength: z.string().min(1),
  similarInternalStrategies: z.array(z.string()),
  risks: z.array(z.string()),
  recommendation: IdeaCardRecommendationSchema,
  createdAt: z.string().datetime(),
});

export type IdeaCard = z.infer<typeof IdeaCardSchema>;

export const exampleIdeaCard = {
  schemaVersion: IDEA_CARD_SCHEMA_VERSION,
  ideaCardId: "018f4b3a-6e3a-7c4e-9b1a-0000000000c1",
  campaignId: "018f4b3a-6e3a-7c4e-9b1a-000000000002",
  createdByAgentRunId: null,
  title: "Funding-rate mean reversion on BTC perpetuals",
  hypothesis: "Extreme positive funding rates precede short-term downward mean reversion.",
  sourceSummary: "Public exchange funding-rate history and prior academic literature on perp basis trades.",
  sourceLinks: [{ title: "Bybit funding rate history", url: "https://www.bybit.com/en/announcement-info/fund-rate/" }],
  marketMechanism: "Overcrowded leveraged longs pay a funding premium that tends to unwind.",
  expectedDirection: "SHORT",
  targetAssets: ["BYBIT:BTCUSDT.P"],
  targetTimeframes: ["240"],
  expectedRegime: "High-leverage, trending-up markets with elevated funding",
  failureRegime: "Low-volatility chop with near-zero funding",
  requiredInputs: ["funding_rate_history"],
  pineFeasibility: "Funding rate is not natively available in Pine v6 without an external data workaround; needs a falsification pass before committing to Pine Engineer.",
  expectedTradeFrequency: "2-5 trades per month",
  cheapestFalsificationTest: "Backtest a simple funding-rate threshold rule on 2 years of BTC data before any Pine work.",
  noveltyScore: 0.4,
  evidenceStrength: "Moderate — public literature exists but internal replication is untested.",
  similarInternalStrategies: [],
  risks: ["Funding data availability inside the runner is unconfirmed."],
  recommendation: "RESEARCH",
  createdAt: "2026-08-07T12:00:00Z",
} satisfies z.input<typeof IdeaCardSchema>;

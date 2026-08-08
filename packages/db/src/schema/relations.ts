import { relations } from "drizzle-orm";
import { organisations, users, memberships } from "./identity.js";
import { campaigns, researchTasks } from "./research.js";
import { strategies, strategyVersions, strategyLineage, strategyDefinitions, pineRevisions } from "./strategy.js";
import { backtestRuns, trades, equityPoints, drawdownPoints } from "./testing.js";
import { artefacts, tradingviewVerifications, reportUploads, parityReports } from "./verification.js";
import { committeeDecisions } from "./governance.js";
import { forwardDeployments, signalEvents, paperOrders, paperFills, forwardEquityPoints } from "./forward.js";
import { promptVersions } from "./agent-runtime.js";
import { benchmarkSuites, benchmarkTasks, practiceRuns, promptPromotions } from "./practice.js";
import { portfolioSnapshots } from "./portfolio.js";

export const organisationsRelations = relations(organisations, ({ many }) => ({
  memberships: many(memberships),
  campaigns: many(campaigns),
  strategies: many(strategies),
  portfolioSnapshots: many(portfolioSnapshots),
}));

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(memberships),
}));

export const membershipsRelations = relations(memberships, ({ one }) => ({
  organisation: one(organisations, {
    fields: [memberships.organisationId],
    references: [organisations.id],
  }),
  user: one(users, { fields: [memberships.userId], references: [users.id] }),
}));

export const campaignsRelations = relations(campaigns, ({ one, many }) => ({
  organisation: one(organisations, {
    fields: [campaigns.organisationId],
    references: [organisations.id],
  }),
  researchTasks: many(researchTasks),
  strategies: many(strategies),
}));

export const researchTasksRelations = relations(researchTasks, ({ one }) => ({
  campaign: one(campaigns, { fields: [researchTasks.campaignId], references: [campaigns.id] }),
}));

export const strategiesRelations = relations(strategies, ({ one, many }) => ({
  organisation: one(organisations, {
    fields: [strategies.organisationId],
    references: [organisations.id],
  }),
  campaign: one(campaigns, { fields: [strategies.campaignId], references: [campaigns.id] }),
  versions: many(strategyVersions),
}));

export const strategyVersionsRelations = relations(strategyVersions, ({ one, many }) => ({
  strategy: one(strategies, {
    fields: [strategyVersions.strategyId],
    references: [strategies.id],
  }),
  parentVersion: one(strategyVersions, {
    fields: [strategyVersions.parentVersionId],
    references: [strategyVersions.id],
    relationName: "strategyVersionParent",
  }),
  definition: one(strategyDefinitions, {
    fields: [strategyVersions.id],
    references: [strategyDefinitions.strategyVersionId],
  }),
  pineRevisions: many(pineRevisions),
  backtestRuns: many(backtestRuns),
  parityReports: many(parityReports),
  committeeDecisions: many(committeeDecisions),
  tradingviewVerifications: many(tradingviewVerifications),
  artefacts: many(artefacts),
  forwardDeployments: many(forwardDeployments),
  lineageEntries: many(strategyLineage, { relationName: "strategyLineageForVersion" }),
}));

export const strategyLineageRelations = relations(strategyLineage, ({ one }) => ({
  strategyVersion: one(strategyVersions, {
    fields: [strategyLineage.strategyVersionId],
    references: [strategyVersions.id],
    relationName: "strategyLineageForVersion",
  }),
  parentVersion: one(strategyVersions, {
    fields: [strategyLineage.parentVersionId],
    references: [strategyVersions.id],
  }),
}));

export const strategyDefinitionsRelations = relations(strategyDefinitions, ({ one }) => ({
  strategyVersion: one(strategyVersions, {
    fields: [strategyDefinitions.strategyVersionId],
    references: [strategyVersions.id],
  }),
}));

export const pineRevisionsRelations = relations(pineRevisions, ({ one }) => ({
  strategyVersion: one(strategyVersions, {
    fields: [pineRevisions.strategyVersionId],
    references: [strategyVersions.id],
  }),
}));

export const backtestRunsRelations = relations(backtestRuns, ({ one, many }) => ({
  strategyVersion: one(strategyVersions, {
    fields: [backtestRuns.strategyVersionId],
    references: [strategyVersions.id],
  }),
  trades: many(trades),
  equityPoints: many(equityPoints),
  drawdownPoints: many(drawdownPoints),
  parityReports: many(parityReports),
  artefacts: many(artefacts),
}));

export const tradesRelations = relations(trades, ({ one }) => ({
  backtestRun: one(backtestRuns, { fields: [trades.backtestRunId], references: [backtestRuns.id] }),
}));

export const equityPointsRelations = relations(equityPoints, ({ one }) => ({
  backtestRun: one(backtestRuns, {
    fields: [equityPoints.backtestRunId],
    references: [backtestRuns.id],
  }),
}));

export const drawdownPointsRelations = relations(drawdownPoints, ({ one }) => ({
  backtestRun: one(backtestRuns, {
    fields: [drawdownPoints.backtestRunId],
    references: [backtestRuns.id],
  }),
}));

export const parityReportsRelations = relations(parityReports, ({ one }) => ({
  strategyVersion: one(strategyVersions, {
    fields: [parityReports.strategyVersionId],
    references: [strategyVersions.id],
  }),
  backtestRun: one(backtestRuns, {
    fields: [parityReports.backtestRunId],
    references: [backtestRuns.id],
  }),
  tradingviewVerification: one(tradingviewVerifications, {
    fields: [parityReports.tradingviewVerificationId],
    references: [tradingviewVerifications.id],
  }),
}));

export const artefactsRelations = relations(artefacts, ({ one }) => ({
  strategyVersion: one(strategyVersions, {
    fields: [artefacts.strategyVersionId],
    references: [strategyVersions.id],
  }),
  backtestRun: one(backtestRuns, { fields: [artefacts.backtestRunId], references: [backtestRuns.id] }),
}));

export const tradingviewVerificationsRelations = relations(
  tradingviewVerifications,
  ({ one, many }) => ({
    strategyVersion: one(strategyVersions, {
      fields: [tradingviewVerifications.strategyVersionId],
      references: [strategyVersions.id],
    }),
    reportUploads: many(reportUploads),
    parityReports: many(parityReports),
  }),
);

export const reportUploadsRelations = relations(reportUploads, ({ one }) => ({
  tradingviewVerification: one(tradingviewVerifications, {
    fields: [reportUploads.tradingviewVerificationId],
    references: [tradingviewVerifications.id],
  }),
  uploadedBy: one(users, { fields: [reportUploads.uploadedByUserId], references: [users.id] }),
}));

export const committeeDecisionsRelations = relations(committeeDecisions, ({ one }) => ({
  strategyVersion: one(strategyVersions, {
    fields: [committeeDecisions.strategyVersionId],
    references: [strategyVersions.id],
  }),
}));

export const forwardDeploymentsRelations = relations(forwardDeployments, ({ one, many }) => ({
  strategyVersion: one(strategyVersions, {
    fields: [forwardDeployments.strategyVersionId],
    references: [strategyVersions.id],
  }),
  signalEvents: many(signalEvents),
  paperOrders: many(paperOrders),
  equityPoints: many(forwardEquityPoints),
}));

export const signalEventsRelations = relations(signalEvents, ({ one, many }) => ({
  forwardDeployment: one(forwardDeployments, {
    fields: [signalEvents.forwardDeploymentId],
    references: [forwardDeployments.id],
  }),
  paperOrders: many(paperOrders),
}));

export const paperOrdersRelations = relations(paperOrders, ({ one, many }) => ({
  forwardDeployment: one(forwardDeployments, {
    fields: [paperOrders.forwardDeploymentId],
    references: [forwardDeployments.id],
  }),
  strategyVersion: one(strategyVersions, {
    fields: [paperOrders.strategyVersionId],
    references: [strategyVersions.id],
  }),
  signalEvent: one(signalEvents, {
    fields: [paperOrders.signalEventId],
    references: [signalEvents.id],
  }),
  fills: many(paperFills),
}));

export const paperFillsRelations = relations(paperFills, ({ one }) => ({
  paperOrder: one(paperOrders, {
    fields: [paperFills.paperOrderId],
    references: [paperOrders.id],
  }),
}));

export const forwardEquityPointsRelations = relations(forwardEquityPoints, ({ one }) => ({
  forwardDeployment: one(forwardDeployments, {
    fields: [forwardEquityPoints.forwardDeploymentId],
    references: [forwardDeployments.id],
  }),
}));

export const promptVersionsRelations = relations(promptVersions, ({ many }) => ({
  practiceRuns: many(practiceRuns),
}));

export const benchmarkSuitesRelations = relations(benchmarkSuites, ({ many }) => ({
  tasks: many(benchmarkTasks),
}));

export const benchmarkTasksRelations = relations(benchmarkTasks, ({ one, many }) => ({
  suite: one(benchmarkSuites, {
    fields: [benchmarkTasks.benchmarkSuiteId],
    references: [benchmarkSuites.id],
  }),
  practiceRuns: many(practiceRuns),
}));

export const practiceRunsRelations = relations(practiceRuns, ({ one }) => ({
  benchmarkTask: one(benchmarkTasks, {
    fields: [practiceRuns.benchmarkTaskId],
    references: [benchmarkTasks.id],
  }),
  promptVersion: one(promptVersions, {
    fields: [practiceRuns.promptVersionId],
    references: [promptVersions.id],
  }),
}));

export const portfolioSnapshotsRelations = relations(portfolioSnapshots, ({ one }) => ({
  organisation: one(organisations, {
    fields: [portfolioSnapshots.organisationId],
    references: [organisations.id],
  }),
}));

export const promptPromotionsRelations = relations(promptPromotions, ({ one }) => ({
  challengerPromptVersion: one(promptVersions, {
    fields: [promptPromotions.challengerPromptVersionId],
    references: [promptVersions.id],
    relationName: "promotionChallenger",
  }),
  championPromptVersion: one(promptVersions, {
    fields: [promptPromotions.championPromptVersionId],
    references: [promptVersions.id],
    relationName: "promotionChampion",
  }),
}));

import { uuidv7 } from "uuidv7";
import { z } from "zod";

/**
 * Branded string type, per CLAUDE.md 7.2:
 *   type StrategyVersionId = string & { readonly __brand: "StrategyVersionId" };
 */
export type Brand<B extends string> = string & { readonly __brand: B };

export function createId<B extends string>(): Brand<B> {
  return uuidv7() as Brand<B>;
}

export function idSchema<B extends string>() {
  return z
    .string()
    .uuid()
    .transform((value) => value as Brand<B>);
}

export type OrganisationId = Brand<"OrganisationId">;
export type UserId = Brand<"UserId">;
export type MembershipId = Brand<"MembershipId">;
export type CampaignId = Brand<"CampaignId">;
export type ResearchTaskId = Brand<"ResearchTaskId">;
export type IdeaCardId = Brand<"IdeaCardId">;
export type PromptVersionId = Brand<"PromptVersionId">;
export type StrategyId = Brand<"StrategyId">;
export type StrategyVersionId = Brand<"StrategyVersionId">;
export type StrategyLineageId = Brand<"StrategyLineageId">;
export type StrategyDefinitionId = Brand<"StrategyDefinitionId">;
export type ParameterManifestId = Brand<"ParameterManifestId">;
export type PineRevisionId = Brand<"PineRevisionId">;
export type ArtefactId = Brand<"ArtefactId">;
export type TradingViewVerificationId = Brand<"TradingViewVerificationId">;
export type ReportUploadId = Brand<"ReportUploadId">;
export type BacktestPlanId = Brand<"BacktestPlanId">;
export type BacktestRunId = Brand<"BacktestRunId">;
export type TradeId = Brand<"TradeId">;
export type EquityPointId = Brand<"EquityPointId">;
export type DrawdownPointId = Brand<"DrawdownPointId">;
export type MetricSnapshotId = Brand<"MetricSnapshotId">;
export type ParityReportId = Brand<"ParityReportId">;
export type ValidationReportId = Brand<"ValidationReportId">;
export type RobustnessTestId = Brand<"RobustnessTestId">;
export type CommitteeDecisionId = Brand<"CommitteeDecisionId">;
export type WorkflowTransitionId = Brand<"WorkflowTransitionId">;
export type PolicyVersionId = Brand<"PolicyVersionId">;
export type ForwardDeploymentId = Brand<"ForwardDeploymentId">;
export type ForwardSignalId = Brand<"ForwardSignalId">;
export type PaperOrderId = Brand<"PaperOrderId">;
export type PaperFillId = Brand<"PaperFillId">;
export type ForwardEquityPointId = Brand<"ForwardEquityPointId">;
export type AgentRunId = Brand<"AgentRunId">;
export type AgentTaskId = Brand<"AgentTaskId">;
export type HandoffId = Brand<"HandoffId">;
export type DomainEventId = Brand<"DomainEventId">;
export type AuditEventId = Brand<"AuditEventId">;
export type OutboxEventId = Brand<"OutboxEventId">;
export type IdempotencyRecordId = Brand<"IdempotencyRecordId">;
export type BenchmarkSuiteId = Brand<"BenchmarkSuiteId">;
export type BenchmarkTaskId = Brand<"BenchmarkTaskId">;
export type PracticeRunId = Brand<"PracticeRunId">;
export type PromptPromotionId = Brand<"PromptPromotionId">;
export type PortfolioSnapshotId = Brand<"PortfolioSnapshotId">;

export const OrganisationIdSchema = idSchema<"OrganisationId">();
export const UserIdSchema = idSchema<"UserId">();
export const MembershipIdSchema = idSchema<"MembershipId">();
export const CampaignIdSchema = idSchema<"CampaignId">();
export const ResearchTaskIdSchema = idSchema<"ResearchTaskId">();
export const IdeaCardIdSchema = idSchema<"IdeaCardId">();
export const PromptVersionIdSchema = idSchema<"PromptVersionId">();
export const StrategyIdSchema = idSchema<"StrategyId">();
export const StrategyVersionIdSchema = idSchema<"StrategyVersionId">();
export const StrategyLineageIdSchema = idSchema<"StrategyLineageId">();
export const StrategyDefinitionIdSchema = idSchema<"StrategyDefinitionId">();
export const ParameterManifestIdSchema = idSchema<"ParameterManifestId">();
export const PineRevisionIdSchema = idSchema<"PineRevisionId">();
export const ArtefactIdSchema = idSchema<"ArtefactId">();
export const TradingViewVerificationIdSchema = idSchema<"TradingViewVerificationId">();
export const ReportUploadIdSchema = idSchema<"ReportUploadId">();
export const BacktestPlanIdSchema = idSchema<"BacktestPlanId">();
export const BacktestRunIdSchema = idSchema<"BacktestRunId">();
export const TradeIdSchema = idSchema<"TradeId">();
export const EquityPointIdSchema = idSchema<"EquityPointId">();
export const DrawdownPointIdSchema = idSchema<"DrawdownPointId">();
export const MetricSnapshotIdSchema = idSchema<"MetricSnapshotId">();
export const ParityReportIdSchema = idSchema<"ParityReportId">();
export const ValidationReportIdSchema = idSchema<"ValidationReportId">();
export const RobustnessTestIdSchema = idSchema<"RobustnessTestId">();
export const CommitteeDecisionIdSchema = idSchema<"CommitteeDecisionId">();
export const WorkflowTransitionIdSchema = idSchema<"WorkflowTransitionId">();
export const PolicyVersionIdSchema = idSchema<"PolicyVersionId">();
export const ForwardDeploymentIdSchema = idSchema<"ForwardDeploymentId">();
export const ForwardSignalIdSchema = idSchema<"ForwardSignalId">();
export const PaperOrderIdSchema = idSchema<"PaperOrderId">();
export const PaperFillIdSchema = idSchema<"PaperFillId">();
export const ForwardEquityPointIdSchema = idSchema<"ForwardEquityPointId">();
export const AgentRunIdSchema = idSchema<"AgentRunId">();
export const AgentTaskIdSchema = idSchema<"AgentTaskId">();
export const HandoffIdSchema = idSchema<"HandoffId">();
export const DomainEventIdSchema = idSchema<"DomainEventId">();
export const AuditEventIdSchema = idSchema<"AuditEventId">();
export const OutboxEventIdSchema = idSchema<"OutboxEventId">();
export const IdempotencyRecordIdSchema = idSchema<"IdempotencyRecordId">();
export const BenchmarkSuiteIdSchema = idSchema<"BenchmarkSuiteId">();
export const BenchmarkTaskIdSchema = idSchema<"BenchmarkTaskId">();
export const PracticeRunIdSchema = idSchema<"PracticeRunId">();
export const PromptPromotionIdSchema = idSchema<"PromptPromotionId">();
export const PortfolioSnapshotIdSchema = idSchema<"PortfolioSnapshotId">();

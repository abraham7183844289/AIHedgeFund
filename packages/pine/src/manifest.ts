import { z } from "zod";
import type { StrategyDefinition } from "@arf-os/contracts";

export const PINE_MANIFEST_SCHEMA_VERSION = "1.0.0";

/**
 * CLAUDE.md section 12 assigns "Manifest types" to packages/pine, not
 * packages/contracts — this is deliberately a different concept from
 * @arf-os/contracts' ParameterManifestSchema (the strategy's tunable
 * input declarations). PineManifestSchema is the *compile-time settings*
 * manifest: the strategy() call's properties plus the segment/alert
 * fields section 12.1 requires every generated source to default to. One
 * of these, serialised, is what pine_revisions.manifestObjectKey points
 * at (packages/db/src/schema/strategy.ts).
 */
export const PineManifestSchema = z.object({
  schemaVersion: z.literal(PINE_MANIFEST_SCHEMA_VERSION),
  pineVersion: z.literal(6),
  title: z.string().min(1),
  shortTitle: z.string().min(1).max(10),
  overlay: z.boolean(),
  pyramiding: z.number().int().min(0),
  calcOnEveryTick: z.boolean(),
  processOrdersOnClose: z.boolean(),
  defaultQtyType: z.enum(["percent_of_equity", "fixed", "cash"]),
  defaultQtyValue: z.number().positive(),
  initialCapital: z.number().positive(),
  currency: z.string().min(1),
  commissionType: z.enum(["percent", "cash_per_order", "cash_per_contract"]),
  commissionValue: z.number().nonnegative(),
  slippageTicks: z.number().nonnegative(),
  marginLongPercent: z.number().positive(),
  marginShortPercent: z.number().positive(),
  segment: z.object({
    startDate: z.string().datetime(),
    endDate: z.string().datetime(),
  }),
  alertPayloadVersion: z.string().min(1),
});

export type PineManifest = z.infer<typeof PineManifestSchema>;

export interface DeriveManifestExtras {
  title: string;
  shortTitle: string;
  defaultQtyType?: PineManifest["defaultQtyType"];
  initialCapital: number;
  currency: string;
  segment: PineManifest["segment"];
  alertPayloadVersion?: string;
}

/**
 * The five CLAUDE.md 12.2 "source/manifest mismatch" fields
 * (pyramiding, commission, slippage, margin) are also declared on
 * StrategyDefinition (@arf-os/contracts). Deriving them here instead of
 * letting a caller construct a PineManifest independently makes a
 * mismatch structurally impossible rather than a discipline the caller
 * has to remember -- generatePineBoilerplate (templates.ts) reads its
 * strategy() property values from the same StrategyDefinition, so a
 * manifest built by this function always agrees with the source it
 * describes.
 */
export function deriveManifestFromDefinition(definition: StrategyDefinition, extras: DeriveManifestExtras): PineManifest {
  const marginPercent = 100 / definition.risk.leverage;
  return {
    schemaVersion: PINE_MANIFEST_SCHEMA_VERSION,
    pineVersion: 6,
    title: extras.title,
    shortTitle: extras.shortTitle,
    overlay: true,
    pyramiding: definition.execution.pyramiding,
    calcOnEveryTick: definition.execution.calcOnEveryTick,
    processOrdersOnClose: definition.execution.processOnClose,
    defaultQtyType: extras.defaultQtyType ?? "percent_of_equity",
    defaultQtyValue: definition.risk.sizePercent,
    initialCapital: extras.initialCapital,
    currency: extras.currency,
    commissionType: definition.costs.commissionType,
    commissionValue: definition.costs.commissionValue,
    slippageTicks: definition.costs.slippageTicks,
    marginLongPercent: marginPercent,
    marginShortPercent: marginPercent,
    segment: extras.segment,
    alertPayloadVersion: extras.alertPayloadVersion ?? "1.0.0",
  };
}

export const examplePineManifest = {
  schemaVersion: PINE_MANIFEST_SCHEMA_VERSION,
  pineVersion: 6,
  title: "ARF-OS Strategy Template",
  shortTitle: "ARF",
  overlay: true,
  pyramiding: 0,
  calcOnEveryTick: false,
  processOrdersOnClose: true,
  defaultQtyType: "percent_of_equity",
  defaultQtyValue: 100,
  initialCapital: 10000,
  currency: "USD",
  commissionType: "percent",
  commissionValue: 0.05,
  slippageTicks: 2,
  marginLongPercent: 100,
  marginShortPercent: 100,
  segment: {
    startDate: "2018-01-01T00:00:00Z",
    endDate: "2099-01-01T00:00:00Z",
  },
  alertPayloadVersion: "1.0.0",
} satisfies z.input<typeof PineManifestSchema>;

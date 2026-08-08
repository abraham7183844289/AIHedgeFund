import { z } from "zod";
import { ParameterManifestIdSchema, StrategyVersionIdSchema } from "../ids.js";
import { ParameterDeclarationSchema } from "./strategy-definition.js";

export const PARAMETER_MANIFEST_SCHEMA_VERSION = "1.0.0";

/**
 * Spec section 7.5 responsibility: "Implements inputs from the parameter
 * manifest." No dedicated field list is given beyond the SDL's `parameters[]`
 * array (section 9.1) — this wraps that same declaration shape with the
 * identity/hash fields a stored, immutable manifest needs.
 */
export const ParameterManifestSchema = z.object({
  schemaVersion: z.literal(PARAMETER_MANIFEST_SCHEMA_VERSION),
  parameterManifestId: ParameterManifestIdSchema,
  strategyVersionId: StrategyVersionIdSchema,
  parameters: z.array(ParameterDeclarationSchema).min(1),
  manifestHash: z.string().min(1),
  createdAt: z.string().datetime(),
});

export type ParameterManifest = z.infer<typeof ParameterManifestSchema>;

export const exampleParameterManifest = {
  schemaVersion: PARAMETER_MANIFEST_SCHEMA_VERSION,
  parameterManifestId: "018f4b3a-6e3a-7c4e-9b1a-000000000020",
  strategyVersionId: "018f4b3a-6e3a-7c4e-9b1a-000000000021",
  parameters: [
    { key: "fast_length", type: "int", default: 20, min: 10, max: 50, step: 5 },
    { key: "slow_length", type: "int", default: 50, min: 30, max: 100, step: 5 },
  ],
  manifestHash: "sha256:1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b",
  createdAt: "2026-08-07T12:00:00Z",
} satisfies z.input<typeof ParameterManifestSchema>;

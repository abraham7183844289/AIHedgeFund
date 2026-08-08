import { describe, expect, it } from "vitest";
import {
  METRIC_SNAPSHOT_SCHEMA_VERSION,
  MetricSnapshotSchema,
  exampleMetricSnapshot,
} from "../../src/schemas/metric-snapshot.js";

describe("MetricSnapshotSchema", () => {
  it("exports a schemaVersion", () => {
    expect(METRIC_SNAPSHOT_SCHEMA_VERSION).toBe("1.0.0");
  });

  it("parses a valid example", () => {
    expect(() => MetricSnapshotSchema.parse(exampleMetricSnapshot)).not.toThrow();
  });

  it("rejects an unknown metricName", () => {
    const invalid = { ...exampleMetricSnapshot, metricName: "SHARPE_RATIO" };
    expect(MetricSnapshotSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects an unknown scopeType", () => {
    const invalid = { ...exampleMetricSnapshot, scopeType: "GLOBAL" };
    expect(MetricSnapshotSchema.safeParse(invalid).success).toBe(false);
  });
});

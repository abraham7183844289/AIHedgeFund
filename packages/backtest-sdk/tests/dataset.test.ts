import { describe, expect, it } from "vitest";
import { generateFixtureDataset, standardFixtureDataset } from "../src/dataset.js";

describe("generateFixtureDataset", () => {
  it("is deterministic for a fixed seed", () => {
    const a = generateFixtureDataset({ seed: 7, barCount: 50, startTime: new Date("2024-01-01T00:00:00Z"), barIntervalMs: 3_600_000, startPrice: 100, volatility: 0.02 });
    const b = generateFixtureDataset({ seed: 7, barCount: 50, startTime: new Date("2024-01-01T00:00:00Z"), barIntervalMs: 3_600_000, startPrice: 100, volatility: 0.02 });
    expect(a).toEqual(b);
  });

  it("produces different output for a different seed", () => {
    const a = generateFixtureDataset({ seed: 1, barCount: 50, startTime: new Date("2024-01-01T00:00:00Z"), barIntervalMs: 3_600_000, startPrice: 100, volatility: 0.02 });
    const b = generateFixtureDataset({ seed: 2, barCount: 50, startTime: new Date("2024-01-01T00:00:00Z"), barIntervalMs: 3_600_000, startPrice: 100, volatility: 0.02 });
    expect(a).not.toEqual(b);
  });

  it("produces the requested number of bars with monotonically increasing timestamps", () => {
    const bars = generateFixtureDataset({ seed: 3, barCount: 20, startTime: new Date("2024-01-01T00:00:00Z"), barIntervalMs: 60_000, startPrice: 50, volatility: 0.01 });
    expect(bars).toHaveLength(20);
    for (let i = 1; i < bars.length; i++) {
      expect(bars[i]!.time.getTime()).toBeGreaterThan(bars[i - 1]!.time.getTime());
    }
  });

  it("keeps high/low consistent with open/close on every bar", () => {
    const bars = generateFixtureDataset({ seed: 5, barCount: 200, startTime: new Date("2024-01-01T00:00:00Z"), barIntervalMs: 60_000, startPrice: 1000, volatility: 0.03 });
    for (const bar of bars) {
      expect(bar.high).toBeGreaterThanOrEqual(Math.max(bar.open, bar.close));
      expect(bar.low).toBeLessThanOrEqual(Math.min(bar.open, bar.close));
      expect(bar.low).toBeGreaterThan(0);
    }
  });

  it("standardFixtureDataset is the same fixed dataset every call", () => {
    expect(standardFixtureDataset()).toEqual(standardFixtureDataset());
    expect(standardFixtureDataset()).toHaveLength(500);
  });
});

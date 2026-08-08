import { describe, expect, it } from "vitest";
import { ReferenceRunner } from "../src/runners/reference-runner.js";
import { RunnerCancelNotSupportedError } from "../src/types.js";
import type { OhlcBar } from "../src/types.js";

const HOUR = 3_600_000;
const baseTime = new Date("2024-01-01T00:00:00Z");

/**
 * Hand-calculated fixture (closes: 10,10,10,12,14,16,14,12,10,10,10,10;
 * open=close on every bar for predictable fill prices). With fastLength=2,
 * slowLength=3: SMA2/SMA3 crossover produces exactly one long entry at
 * bar[4]'s open (14) and exit at bar[8]'s open (10) -- worked out by hand
 * in the PR description / packages/backtest-sdk/README.md, not derived
 * from running this code.
 */
function flatBars(closes: number[]): OhlcBar[] {
  return closes.map((value, i) => ({
    time: new Date(baseTime.getTime() + i * HOUR),
    open: value,
    high: value,
    low: value,
    close: value,
    volume: 100,
  }));
}

const CLOSES = [10, 10, 10, 12, 14, 16, 14, 12, 10, 10, 10, 10];

describe("ReferenceRunner.capabilities", () => {
  it("declares its identity and that it doesn't compile or cancel", () => {
    const caps = new ReferenceRunner().capabilities();
    expect(caps.runnerName).toBe("reference-runner");
    expect(caps.supportsCompile).toBe(false);
    expect(caps.supportsCancel).toBe(false);
  });
});

describe("ReferenceRunner.compile", () => {
  it("hashes the source without executing it", async () => {
    const result = await new ReferenceRunner().compile({ source: "//@version=6\nstrategy(\"x\")", manifest: {} });
    expect(result.status).toBe("SUCCEEDED");
    expect(result.codeHash).toMatch(/^sha256:[a-f0-9]{64}$/);
  });
});

describe("ReferenceRunner.cancel", () => {
  it("throws RunnerCancelNotSupportedError (runs synchronously, nothing in flight)", async () => {
    await expect(new ReferenceRunner().cancel("some-run-id")).rejects.toBeInstanceOf(RunnerCancelNotSupportedError);
  });
});

describe("ReferenceRunner.run", () => {
  it("produces exactly the hand-calculated trade with zero cost/slippage", async () => {
    const runner = new ReferenceRunner();
    const result = await runner.run({
      strategyVersionId: "sv-1",
      source: "fixture source",
      manifest: {},
      parameters: { fastLength: 2, slowLength: 3 },
      symbol: "TEST",
      timeframe: "60",
      datasetVersionId: "hand-fixture-1",
      bars: flatBars(CLOSES),
      initialCapital: 1000,
      costModel: { commissionType: "percent", commissionValue: 0, slippageTicks: 0 },
      executionModel: { fillModel: "next-bar-open" },
    });

    expect(result.status).toBe("SUCCEEDED");
    expect(result.trades).toHaveLength(1);
    const [trade] = result.trades;
    expect(trade).toMatchObject({ direction: "LONG", entryPrice: 14, exitPrice: 10, quantity: 1, grossPnl: -4, fees: 0, netPnl: -4 });
    expect(trade!.entryTime).toEqual(new Date(baseTime.getTime() + 4 * HOUR));
    expect(trade!.exitTime).toEqual(new Date(baseTime.getTime() + 8 * HOUR));
  });

  it("applies commission and slippage per the documented basis-point/percent formulas", async () => {
    const runner = new ReferenceRunner();
    const result = await runner.run({
      strategyVersionId: "sv-1",
      source: "fixture source",
      manifest: {},
      parameters: { fastLength: 2, slowLength: 3 },
      symbol: "TEST",
      timeframe: "60",
      datasetVersionId: "hand-fixture-1",
      bars: flatBars(CLOSES),
      initialCapital: 1000,
      costModel: { commissionType: "percent", commissionValue: 1, slippageTicks: 50 },
      executionModel: { fillModel: "next-bar-open" },
    });

    expect(result.trades).toHaveLength(1);
    const [trade] = result.trades;
    // entryPrice = 14 * 1.005 = 14.07; exitPrice = 10 * 0.995 = 9.95
    expect(trade!.entryPrice).toBeCloseTo(14.07, 6);
    expect(trade!.exitPrice).toBeCloseTo(9.95, 6);
    // fees = 14.07*0.01 + 9.95*0.01 = 0.2402
    expect(trade!.fees).toBeCloseTo(0.2402, 6);
    expect(trade!.netPnl).toBeCloseTo(trade!.grossPnl - 0.2402, 6);
  });

  it("fails with INSUFFICIENT_BARS rather than guessing when there isn't enough data", async () => {
    const runner = new ReferenceRunner();
    const result = await runner.run({
      strategyVersionId: "sv-1",
      source: "fixture source",
      manifest: {},
      parameters: { fastLength: 2, slowLength: 30 },
      symbol: "TEST",
      timeframe: "60",
      datasetVersionId: "hand-fixture-1",
      bars: flatBars(CLOSES),
      initialCapital: 1000,
      costModel: { commissionType: "percent", commissionValue: 0, slippageTicks: 0 },
      executionModel: { fillModel: "next-bar-open" },
    });

    expect(result.status).toBe("FAILED");
    expect(result.errorDetails?.code).toBe("INSUFFICIENT_BARS");
    expect(result.trades).toHaveLength(0);
  });

  it("warns rather than rejects when slowLength is not greater than fastLength", async () => {
    const runner = new ReferenceRunner();
    const result = await runner.run({
      strategyVersionId: "sv-1",
      source: "fixture source",
      manifest: {},
      parameters: { fastLength: 5, slowLength: 5 },
      symbol: "TEST",
      timeframe: "60",
      datasetVersionId: "hand-fixture-1",
      bars: flatBars(CLOSES),
      initialCapital: 1000,
      costModel: { commissionType: "percent", commissionValue: 0, slippageTicks: 0 },
      executionModel: { fillModel: "next-bar-open" },
    });

    expect(result.status).toBe("SUCCEEDED");
    expect(result.warnings.some((w) => w.includes("not greater than"))).toBe(true);
  });
});

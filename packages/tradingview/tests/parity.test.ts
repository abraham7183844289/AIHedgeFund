import { describe, expect, it } from "vitest";
import { computeParity, DEFAULT_PARITY_TOLERANCES, type LocalParityEvidence, type LocalTradeForParity } from "../src/parity.js";
import type { ParsedTrade } from "../src/types.js";

function reportedTrade(overrides: Partial<ParsedTrade> = {}): ParsedTrade {
  return {
    tradeNumber: 1,
    direction: "LONG",
    entryTime: "2025-01-01 09:30",
    exitTime: "2025-01-01 15:00",
    entryPrice: 100,
    exitPrice: 110,
    quantity: 1,
    profit: 10,
    profitPercent: 10,
    runUp: null,
    drawdown: null,
    cumulativeProfit: 10,
    ...overrides,
  };
}

function localTrade(overrides: Partial<LocalTradeForParity> = {}): LocalTradeForParity {
  return { direction: "LONG", entryPrice: 100, exitPrice: 110, quantity: 1, netPnl: 10, ...overrides };
}

describe("computeParity", () => {
  it("returns INSUFFICIENT_DATA when there are no local trades to compare against", () => {
    const local: LocalParityEvidence = { trades: [], netProfit: null, commission: null, maxDrawdownPct: null, totalReturnPct: null };
    const reported = { trades: [reportedTrade()] };

    const result = computeParity(local, reported);

    expect(result.status).toBe("INSUFFICIENT_DATA");
    expect(result.closedTradeCountLocal).toBe(0);
  });

  it("fails when the reported List of Trades export has no closed trades", () => {
    const local: LocalParityEvidence = { trades: [localTrade()], netProfit: 10, commission: 0, maxDrawdownPct: 0.05, totalReturnPct: 1 };
    const reported = { trades: [] };

    const result = computeParity(local, reported);

    expect(result.status).toBe("FAIL");
    expect(result.firstDivergence).toContain("no closed trades");
  });

  it("passes when every trade matches within tolerance and reports the tolerance version used", () => {
    const local: LocalParityEvidence = {
      trades: [localTrade(), localTrade({ entryPrice: 200, exitPrice: 190, direction: "SHORT", netPnl: -10 })],
      netProfit: 0,
      commission: 2,
      maxDrawdownPct: 0.1,
      totalReturnPct: 0,
    };
    const reported = {
      trades: [reportedTrade(), reportedTrade({ tradeNumber: 2, direction: "SHORT", entryPrice: 200, exitPrice: 190, profit: -10, cumulativeProfit: 0 })],
    };

    const result = computeParity(local, reported);

    expect(result.status).toBe("PASS");
    expect(result.firstDivergence).toBeNull();
    expect(result.firstTradeMatches).toBe(true);
    expect(result.lastTradeMatches).toBe(true);
    expect(result.closedTradeCountLocal).toBe(2);
    expect(result.closedTradeCountReported).toBe(2);
    expect(result.netProfitReported).toBe(0);
    expect(result.toleranceVersion).toBe(DEFAULT_PARITY_TOLERANCES.toleranceVersion);
    // Commission/max-drawdown/total-return are not verified against the Performance Summary this phase (see README) -- reported side stays null.
    expect(result.commissionReported).toBeNull();
    expect(result.maxDrawdownReported).toBeNull();
    expect(result.totalReturnPctReported).toBeNull();
  });

  it("fails on a closed-trade count mismatch before comparing anything else", () => {
    const local: LocalParityEvidence = { trades: [localTrade(), localTrade()], netProfit: 20, commission: 0, maxDrawdownPct: 0, totalReturnPct: 0 };
    const reported = { trades: [reportedTrade()] };

    const result = computeParity(local, reported);

    expect(result.status).toBe("FAIL");
    expect(result.firstDivergence).toBe("closed trade count: local=2 reported=1");
  });

  it("reports the first diverging trade's direction mismatch, not just an aggregate difference", () => {
    const local: LocalParityEvidence = {
      trades: [localTrade(), localTrade({ direction: "SHORT" })],
      netProfit: 20,
      commission: 0,
      maxDrawdownPct: 0,
      totalReturnPct: 0,
    };
    const reported = { trades: [reportedTrade(), reportedTrade({ tradeNumber: 2, direction: "LONG" })] };

    const result = computeParity(local, reported);

    expect(result.status).toBe("FAIL");
    expect(result.firstDivergence).toBe("trade #2 direction: local=SHORT reported=LONG");
  });

  it("fails when entry price is outside the configured tolerance", () => {
    const local: LocalParityEvidence = { trades: [localTrade({ entryPrice: 100 })], netProfit: 10, commission: 0, maxDrawdownPct: 0, totalReturnPct: 0 };
    const reported = { trades: [reportedTrade({ entryPrice: 105 })] };

    const result = computeParity(local, reported);

    expect(result.status).toBe("FAIL");
    expect(result.firstDivergence).toContain("entry price");
  });

  it("passes when price differs only within the configured tolerance", () => {
    const local: LocalParityEvidence = { trades: [localTrade({ entryPrice: 100 })], netProfit: 10, commission: 0, maxDrawdownPct: 0, totalReturnPct: 0 };
    const reported = { trades: [reportedTrade({ entryPrice: 100.05 })] };

    const result = computeParity(local, reported, { ...DEFAULT_PARITY_TOLERANCES, priceTolerancePct: 0.001 });

    expect(result.status).toBe("PASS");
  });

  it("falls back to comparing aggregate net profit when per-trade netPnl is unavailable locally", () => {
    const local: LocalParityEvidence = {
      trades: [localTrade({ netPnl: null }), localTrade({ netPnl: null, direction: "SHORT", entryPrice: 200, exitPrice: 190 })],
      netProfit: 999,
      commission: 0,
      maxDrawdownPct: 0,
      totalReturnPct: 0,
    };
    const reported = {
      trades: [reportedTrade(), reportedTrade({ tradeNumber: 2, direction: "SHORT", entryPrice: 200, exitPrice: 190, profit: -10 })],
    };

    const result = computeParity(local, reported);

    expect(result.status).toBe("FAIL");
    expect(result.firstDivergence).toContain("net profit");
  });
});

import type { OhlcBar } from "./types.js";

/**
 * A deterministic, seeded synthetic OHLC dataset -- an explicit
 * development fixture (CLAUDE_CODE_BUILD_PROMPT.md: "Do not use fake
 * data outside tests and explicit development fixtures"), never
 * presented as real market data. No real market data source exists in
 * this repo yet; this exists so ReferenceRunner has something concrete
 * to compute real trades against rather than the platform inventing
 * numbers at the trade/metric layer, which is the line CLAUDE.md
 * actually cares about (evidence must be grounded once it leaves the
 * dataset boundary).
 */

/** mulberry32: small, fast, seeded PRNG -- deterministic across runs and platforms, unlike Math.random(). */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GenerateFixtureDatasetInput {
  seed: number;
  barCount: number;
  startTime: Date;
  barIntervalMs: number;
  startPrice: number;
  /** Per-bar volatility as a fraction of price (e.g. 0.01 = 1%). */
  volatility: number;
}

export function generateFixtureDataset(input: GenerateFixtureDatasetInput): OhlcBar[] {
  const random = mulberry32(input.seed);
  const bars: OhlcBar[] = [];
  let price = input.startPrice;

  for (let i = 0; i < input.barCount; i++) {
    const open = price;
    const changeFraction = (random() - 0.5) * 2 * input.volatility;
    const close = Math.max(open * (1 + changeFraction), 0.01);
    const high = Math.max(open, close) * (1 + random() * input.volatility * 0.5);
    const low = Math.min(open, close) * (1 - random() * input.volatility * 0.5);
    const volume = 100 + random() * 900;

    bars.push({
      time: new Date(input.startTime.getTime() + i * input.barIntervalMs),
      open,
      high,
      low: Math.max(low, 0.01),
      close,
      volume,
    });

    price = close;
  }

  return bars;
}

/** A fixed, named fixture -- the same dataset every caller gets when asking for "the standard reference dataset," so results are reproducible across runs and machines. */
export function standardFixtureDataset(): OhlcBar[] {
  return generateFixtureDataset({
    seed: 42,
    barCount: 500,
    startTime: new Date("2024-01-01T00:00:00Z"),
    barIntervalMs: 60 * 60 * 1000,
    startPrice: 40000,
    volatility: 0.015,
  });
}

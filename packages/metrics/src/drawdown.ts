import type { DrawdownPoint, EquityPoint } from "./types.js";

/** Running-peak drawdown from an equity series. drawdownPct is 0 whenever the running peak is not yet positive (an initial capital of 0 or less has no meaningful percentage base). */
export function computeDrawdown(equityPoints: EquityPoint[]): DrawdownPoint[] {
  let peak = -Infinity;
  return equityPoints.map((point) => {
    peak = Math.max(peak, point.equity);
    const drawdown = peak - point.equity;
    const drawdownPct = peak > 0 ? drawdown / peak : 0;
    return { time: point.time, drawdown, drawdownPct };
  });
}

import type { DrawdownPointRow, EquityPointRow } from "@/lib/api-client";

/**
 * CLAUDE.md section 18.4 names "a dedicated time-series library" for
 * equity/drawdown -- deliberately not pulled in here (see
 * @arf-os/backtest-sdk's README "Known limitations"). This is a small,
 * real, self-contained SVG line chart: no fabricated data, just a
 * lighter-weight rendering approach than a full charting dependency
 * would justify for a single-run view.
 */
export function EquityChart({ equityPoints, drawdownPoints }: { equityPoints: EquityPointRow[]; drawdownPoints: DrawdownPointRow[] }) {
  if (equityPoints.length === 0) {
    return <div className="empty-state">No equity series for this run.</div>;
  }

  const width = 800;
  const height = 220;
  const padding = 24;

  const equityValues = equityPoints.map((p) => Number(p.equityValue));
  const min = Math.min(...equityValues);
  const max = Math.max(...equityValues);
  const range = max - min || 1;

  const equityPath = buildPath(equityValues, width, height, padding, min, range);

  const drawdownPcts = drawdownPoints.map((p) => Number(p.drawdownPct));
  const maxDrawdownPct = Math.max(...drawdownPcts, 0.0001);
  const drawdownPath = buildPath(
    drawdownPcts.map((v) => -v),
    width,
    height,
    padding,
    -maxDrawdownPct,
    maxDrawdownPct,
  );

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Equity and drawdown chart" className="code-block" style={{ width: "100%", height: "auto" }}>
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="var(--color-border)" />
        <path d={equityPath} fill="none" stroke="var(--color-accent)" strokeWidth={1.5} />
        <path d={drawdownPath} fill="none" stroke="var(--color-danger)" strokeWidth={1} strokeDasharray="3,3" />
      </svg>
      <p className="strategy-card__meta">
        Equity (solid) from {min.toFixed(2)} to {max.toFixed(2)}. Drawdown (dashed) up to {(maxDrawdownPct * 100).toFixed(2)}%.
      </p>
    </div>
  );
}

function buildPath(values: number[], width: number, height: number, padding: number, min: number, range: number): string {
  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2;
  return values
    .map((value, i) => {
      const x = padding + (i / Math.max(values.length - 1, 1)) * innerWidth;
      const y = padding + innerHeight - ((value - min) / range) * innerHeight;
      return `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

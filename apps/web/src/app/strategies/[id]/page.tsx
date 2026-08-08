import { notFound } from "next/navigation";
import { ApiError, getStrategyDetail } from "@/lib/api-client";
import { Tabs } from "./tabs";

/**
 * CLAUDE.md section 18's Strategy Detail screen. Tabs with a real,
 * wired data source (Evidence summary, SDL, Pine source and manifest,
 * Lineage) render it; tabs this phase has no data source for
 * (TradingView verification, Trades, Equity and drawdown, Metrics,
 * Decisions, Audit) show an explicit empty state per section 25's
 * "UI has loading/empty/error states" -- never a fabricated chart or
 * number standing in for data that doesn't exist yet.
 */
export default async function StrategyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getStrategyDetail(id).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const { strategy, latestVersion, sdl, pineRevision, lineage } = detail;

  const notYetAvailable = (label: string) => <div className="empty-state">{label} is not available yet for this build.</div>;

  const tabs = [
    {
      id: "evidence",
      label: "Evidence summary",
      content: (
        <table className="kv-table">
          <tbody>
            <tr>
              <th>Strategy</th>
              <td>{strategy.name}</td>
            </tr>
            <tr>
              <th>Latest version</th>
              <td>{latestVersion ? `v${latestVersion.versionNumber}` : "No version yet"}</td>
            </tr>
            <tr>
              <th>Approval status</th>
              <td>
                <span className="badge">{latestVersion?.status ?? "NOT YET EVALUATED"}</span>
              </td>
            </tr>
            <tr>
              <th>Definition hash</th>
              <td>{latestVersion?.definitionHash ?? "—"}</td>
            </tr>
            <tr>
              <th>Pine source hash</th>
              <td>{pineRevision?.sourceHash ?? "No Pine revision attached yet"}</td>
            </tr>
          </tbody>
        </table>
      ),
    },
    {
      id: "sdl",
      label: "SDL",
      content: sdl ? (
        <pre className="code-block">{JSON.stringify(sdl.sdl, null, 2)}</pre>
      ) : (
        <div className="empty-state">No Strategy Definition Language document has been attached to this version yet.</div>
      ),
    },
    {
      id: "pine",
      label: "Pine source and manifest",
      content: pineRevision ? (
        <table className="kv-table">
          <tbody>
            <tr>
              <th>Pine version</th>
              <td>{pineRevision.pineVersion}</td>
            </tr>
            <tr>
              <th>Source hash</th>
              <td>{pineRevision.sourceHash}</td>
            </tr>
            <tr>
              <th>Source object key</th>
              <td>{pineRevision.sourceObjectKey}</td>
            </tr>
            <tr>
              <th>Human reviewed</th>
              <td>{pineRevision.humanReviewed ? "Yes" : "No"}</td>
            </tr>
          </tbody>
        </table>
      ) : (
        <div className="empty-state">No Pine revision has been attached to this version yet.</div>
      ),
    },
    {
      id: "tradingview",
      label: "TradingView verification",
      content: (
        <div className="empty-state">
          TradingView verification tasks live on their own screen, not on the strategy directly.{" "}
          <a href={`/strategies/${strategy.id}/verification`}>Open TradingView Verification</a>.
        </div>
      ),
    },
    {
      id: "trades",
      label: "Trades",
      content: (
        <div className="empty-state">
          Trade data lives per backtest run, not on the strategy directly.{" "}
          <a href={`/strategies/${strategy.id}/backtests`}>Open the Backtest Lab</a> to run one and see its trades.
        </div>
      ),
    },
    {
      id: "equity",
      label: "Equity and drawdown",
      content: (
        <div className="empty-state">
          Equity and drawdown charts live per backtest run. <a href={`/strategies/${strategy.id}/backtests`}>Open the Backtest Lab</a>.
        </div>
      ),
    },
    {
      id: "metrics",
      label: "Metrics",
      content: (
        <div className="empty-state">
          Computed metrics live per backtest run. <a href={`/strategies/${strategy.id}/backtests`}>Open the Backtest Lab</a>.
        </div>
      ),
    },
    {
      id: "lineage",
      label: "Lineage",
      content: lineage ? (
        <table className="kv-table">
          <tbody>
            <tr>
              <th>Parent version</th>
              <td>{lineage.parentVersionId ?? "None — this is the first version"}</td>
            </tr>
            <tr>
              <th>Change category</th>
              <td>{lineage.changeCategory}</td>
            </tr>
            <tr>
              <th>Changed fields</th>
              <td>{lineage.changedFields.join(", ") || "—"}</td>
            </tr>
          </tbody>
        </table>
      ) : (
        <div className="empty-state">This is the first version — no lineage record.</div>
      ),
    },
    {
      id: "decisions",
      label: "Decisions",
      content: (
        <div className="empty-state">
          Validation reports live in the Validation Lab, and forward-test deployments live in the Forward Test Monitor -- neither lives on the strategy directly.{" "}
          <a href={`/strategies/${strategy.id}/validation`}>Open the Validation Lab</a> or <a href={`/strategies/${strategy.id}/forward`}>the Forward Test Monitor</a>. Committee decisions are not yet available for this build.
        </div>
      ),
    },
    { id: "audit", label: "Audit", content: notYetAvailable("Audit timeline") },
  ];

  return (
    <div>
      <div className="detail-header">
        <h1 className="detail-header__title">{strategy.name}</h1>
        <a href={`/strategies/${strategy.id}/backtests`} className="badge">
          Backtest Lab
        </a>
        <a href={`/strategies/${strategy.id}/validation`} className="badge">
          Validation Lab
        </a>
        <a href={`/strategies/${strategy.id}/verification`} className="badge">
          TradingView Verification
        </a>
        <a href={`/strategies/${strategy.id}/forward`} className="badge">
          Forward Test Monitor
        </a>
      </div>
      <Tabs tabs={tabs} />
    </div>
  );
}

import { expect, test } from "@playwright/test";

const PERFORMANCE_SUMMARY_CSV = "Metric,Value\nNet Profit,10.00\nTotal Trades,1\n";
const LIST_OF_TRADES_CSV = [
  "Trade #,Type,Date/Time,Price,Contracts,Profit,Profit %,Cum. Profit,Run-up,Drawdown",
  "1,Entry Long,2024-01-15 09:30,100,1,,,,,",
  "1,Exit Long,2024-01-15 14:45,110,1,10,10.00%,10,10,0",
].join("\n");

/**
 * CLAUDE.md section 21.3/21.4 golden path for Phase 14: Strategy Detail
 * -> TradingView Verification -> paste both exported CSVs -> real
 * apps/api parity computation (@arf-os/tradingview's computeParity)
 * against a real local backtest run, not mocked. This test doesn't
 * assert PASS specifically -- the pasted List of Trades won't match
 * whatever the reference runner actually produced for this seeded
 * strategy's fixture dataset, so a FAIL result is the honest, expected
 * outcome here. What matters is that the full upload -> parse ->
 * compute -> persist -> render pipeline works end to end in a real
 * browser.
 */
test.describe("TradingView Verification", () => {
  test("submits a verification and renders its parity comparison", async ({ page }) => {
    await page.goto("/strategies");
    await page.locator(".strategy-card").first().click();

    await page.getByRole("link", { name: "TradingView Verification" }).click();
    await expect(page.locator(".page-title")).toHaveText("TradingView Verification");

    await page.getByLabel("Performance Summary CSV").fill(PERFORMANCE_SUMMARY_CSV);
    await page.getByLabel("List of Trades CSV").fill(LIST_OF_TRADES_CSV);
    await page.getByRole("button", { name: "Submit verification" }).click();

    // The Server Action round-trip runs a real parity check against apps/api
    // (parse both CSVs, query the local run, compute, persist) -- generous
    // timeout for a dev-mode Server Action, not a sign anything is wrong.
    await expect(page).toHaveURL(/\/verification\/[0-9a-f-]+$/, { timeout: 30_000 });
    await expect(page.locator(".detail-header__title")).toContainText("Verification");
    await expect(page.locator("text=Parity comparison")).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Closed trade count" })).toBeVisible();
  });

  test("lists a previously submitted verification", async ({ page }) => {
    // Depends on the previous test in this file having already submitted one
    // (playwright.config.ts pins workers to 1, so test order within a file
    // is deterministic) rather than submitting its own -- two tests each
    // waiting out a slow first hydration in the same run was the source of
    // this suite's flakiness, not a defect in the submit flow itself
    // (already covered end to end by the previous test, plus
    // @arf-os/tradingview's and apps/api's real-Postgres integration tests).
    await page.goto("/strategies");
    await page.locator(".strategy-card").first().click();
    await page.getByRole("link", { name: "TradingView Verification" }).click();

    await expect(page.locator("table.kv-table tbody tr").first()).toBeVisible({ timeout: 10_000 });
  });
});

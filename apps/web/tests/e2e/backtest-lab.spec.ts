import { expect, test } from "@playwright/test";

/**
 * CLAUDE.md section 21.3/21.4 golden path for Phase 12: Strategy Detail
 * -> Backtest Lab -> trigger a real backtest run -> see its equity
 * chart, metrics, and trade table. Against real seeded data and a real
 * apps/api call (@arf-os/backtest-sdk's ReferenceRunner), not mocked.
 */
test.describe("Backtest Lab", () => {
  test("runs a real backtest from the strategy detail page and views its results", async ({ page }) => {
    await page.goto("/strategies");
    await page.locator(".strategy-card").first().click();

    await page.getByRole("link", { name: "Backtest Lab" }).click();
    await expect(page.locator(".page-title")).toHaveText("Backtest Lab");

    await page.getByRole("button", { name: "Run backtest" }).click();
    await expect(page).toHaveURL(/\/backtests\/[0-9a-f-]+$/, { timeout: 15_000 });

    await expect(page.locator(".detail-header__title")).toContainText("Run");
    await expect(page.getByRole("img", { name: "Equity and drawdown chart" })).toBeVisible();
    await expect(page.locator("text=CLOSED_TRADE_COUNT")).toBeVisible();
  });

  test("lists a previously run backtest and shows its trade table", async ({ page }) => {
    await page.goto("/strategies");
    await page.locator(".strategy-card").first().click();
    await page.getByRole("link", { name: "Backtest Lab" }).click();

    // The prior test in this suite already created at least one run for
    // the same seeded strategy; if this is the first run instead, start one.
    const hasRuns = await page.locator("table.kv-table tbody tr").first().isVisible().catch(() => false);
    if (!hasRuns) {
      await page.getByRole("button", { name: "Run backtest" }).click();
      await expect(page).toHaveURL(/\/backtests\/[0-9a-f-]+$/, { timeout: 15_000 });
      await page.goBack();
    }

    await page.locator("table.kv-table tbody tr a").first().click();
    await expect(page.locator("text=Trades")).toBeVisible();
  });
});

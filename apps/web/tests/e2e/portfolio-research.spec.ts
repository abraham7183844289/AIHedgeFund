import { expect, test } from "@playwright/test";

/**
 * CLAUDE.md section 21.3/21.4 golden path for Phase 17: Portfolio
 * Research -> both seeded PAPER_APPROVED strategies appear as candidates
 * (infra/seed.ts) -> pick both -> build a real snapshot via apps/api
 * (packages/metrics' actual correlation/concentration calculations, not
 * mocked) -> view its detail page. Doesn't assert an exact correlation
 * number: this dev database accumulates other e2e specs' backtest runs
 * over a long session, so "the strategy's latest backtest run" isn't
 * pinned to the seed's clean fixture data the way a fresh clone would
 * see it -- packages/metrics' own unit tests and apps/api's integration
 * tests already cover the exact math against controlled fixtures.
 */
test.describe("Portfolio Research", () => {
  test("builds a snapshot from the seeded candidates, renders it, and lists it on the index", async ({ page }) => {
    await page.goto("/portfolio");
    await expect(page.locator(".page-title").first()).toHaveText("Portfolio Research");

    const rows = page.locator("table.kv-table").first().locator("tbody tr");
    await expect(rows).toHaveCount(2, { timeout: 10_000 });
    await rows.nth(0).locator("input[type=checkbox]").check();
    await rows.nth(1).locator("input[type=checkbox]").check();

    const snapshotName = `E2E snapshot ${Date.now()}`;
    await page.getByLabel("Snapshot name").fill(snapshotName);
    await page.getByRole("button", { name: "Build snapshot" }).click();

    await expect(page.getByRole("link", { name: "View this snapshot" })).toBeVisible({ timeout: 10_000 });
    await page.getByRole("link", { name: "View this snapshot" }).click();

    await expect(page).toHaveURL(/\/portfolio\/[0-9a-f-]+$/);
    await expect(page.locator(".detail-header__title")).toHaveText(snapshotName);
    await expect(page.locator("text=2 strategy versions")).toBeVisible();

    const correlationRow = page.locator("table.kv-table").first().locator("tbody tr").first();
    await expect(correlationRow).toBeVisible();

    await expect(page.locator("text=Symbol concentration")).toBeVisible();
    await expect(page.locator("table.kv-table", { hasText: "BYBIT:BTCUSDT.P" })).toBeVisible();

    await page.getByRole("link", { name: "Back to Portfolio Research" }).click();
    await expect(page.getByRole("link", { name: snapshotName })).toBeVisible();
  });
});

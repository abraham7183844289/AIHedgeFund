import { expect, test } from "@playwright/test";

/**
 * CLAUDE.md section 21.3/21.4 golden path for Phase 13. This dev
 * environment has exactly one identity (apps/web's DevAuthProvider
 * reads a single ARF_DEV_USER_TOKEN -- there's no login UI to become a
 * second user), so the browser can only ever exercise the same-user
 * path deterministically: whoever triggers a backtest run is also the
 * only person available to request validation for it, which
 * @arf-os/validation's role separation (CLAUDE.md section 3.4) must
 * reject. That rejection, visible in the UI rather than hidden behind a
 * silently-accepted request, is this phase's most important behaviour
 * to prove in a real browser.
 */
test.describe("Validation Lab", () => {
  test("reaches the Validation Lab from the strategy detail page", async ({ page }) => {
    await page.goto("/strategies");
    await page.locator(".strategy-card").first().click();

    await page.getByRole("link", { name: "Validation Lab" }).click();
    await expect(page.locator(".page-title")).toHaveText("Validation Lab");
    await expect(page.getByRole("button", { name: "Request validation" })).toBeVisible();
  });

  test("rejects a validation request from the same dev user who triggered the backtest run", async ({ page }) => {
    await page.goto("/strategies");
    await page.locator(".strategy-card").first().click();

    // Ensure at least one backtest run exists, triggered by this same dev identity.
    await page.getByRole("link", { name: "Backtest Lab" }).click();
    await page.getByRole("button", { name: "Run backtest" }).click();
    await expect(page).toHaveURL(/\/backtests\/[0-9a-f-]+$/, { timeout: 15_000 });

    // History: .../[id] -> /backtests -> /backtests/[runId]; two steps back reaches the strategy detail page.
    await page.goBack();
    await page.goBack();
    await page.getByRole("link", { name: "Validation Lab" }).click();
    await page.getByRole("button", { name: "Request validation" }).click();

    await expect(page.locator(".error-state")).toContainText("different user");
  });
});

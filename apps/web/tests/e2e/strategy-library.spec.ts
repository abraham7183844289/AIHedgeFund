import { expect, test } from "@playwright/test";

/**
 * CLAUDE.md section 21.3/21.4 golden path: Strategy Library -> Strategy
 * Detail, against real seeded data (pnpm db:seed, infra/seed.ts) -- not
 * mocked responses. Requires apps/api running with a matching
 * DATABASE_URL and apps/web/.env.local pointing at it (see README).
 */
test.describe("Strategy Library and Strategy Detail", () => {
  test("lists the seeded strategy and navigates into its detail tabs", async ({ page }) => {
    await page.goto("/strategies");

    const card = page.locator(".strategy-card").first();
    await expect(card).toBeVisible();
    await expect(card.locator(".strategy-card__name")).not.toBeEmpty();

    await card.click();
    await expect(page.locator(".detail-header__title")).toBeVisible();

    // Evidence summary tab is active by default.
    await expect(page.locator("[role=tabpanel]")).toContainText("Approval status");

    // A tab this phase has no data source for shows an explicit empty state, never fabricated data.
    await page.getByRole("tab", { name: "Trades" }).click();
    await expect(page.locator("[role=tabpanel]")).toContainText("not available yet");
  });

  test("filtering by campaign updates the strategy list via a real query param", async ({ page }) => {
    await page.goto("/strategies");
    const select = page.locator("select#campaignId");
    await expect(select).toBeVisible();

    const firstOption = await select.locator("option").nth(1).getAttribute("value");
    await select.selectOption(firstOption!);

    await expect(page).toHaveURL(new RegExp(`campaignId=${firstOption}`));
  });
});

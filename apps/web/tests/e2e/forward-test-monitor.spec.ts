import { expect, test } from "@playwright/test";

const API_BASE_URL = "http://localhost:4000";
// This dev-seeded strategy's only strategy_version was given a PAPER_APPROVED
// workflow_transitions row out of band (matching the exact seeding shape
// apps/api/tests/integration/forward-deployments.test.ts uses) specifically
// so this suite can exercise the full happy path -- CLAUDE.md section 3.4's
// PAPER_APPROVED gate is otherwise unreachable from a fresh `pnpm db:seed`.
const SEEDED_STRATEGY_VERSION_ID = "019fe171-91bf-70f3-a5e1-1b11842e9743";

/**
 * CLAUDE.md section 21.3/21.4 golden path for Phase 15: Strategy Detail ->
 * Forward Test Monitor -> create a deployment (requires PAPER_APPROVED,
 * see above) -> webhook token shown once -> deployment detail -> send a
 * real signal through the real webhook endpoint (not mocked) -> apps/
 * worker-forward's real outbox-polling loop processes it into a paper fill
 * -> equity renders -> pause -> complete. Depends on apps/api (:4000),
 * apps/web (:3000), and apps/worker-forward all already running against
 * the same seeded Postgres, per playwright.config.ts's no-webServer design.
 */
test.describe("Forward Test Monitor", () => {
  test("creates a deployment, processes a real signal, and completes the lifecycle", async ({ page, request }) => {
    await page.goto("/strategies");
    await page.locator(".strategy-card").first().click();

    await page.getByRole("link", { name: "Forward Test Monitor" }).click();
    await expect(page.locator(".page-title")).toHaveText("Forward Test Monitor");

    await page.getByLabel("Quantity value").fill("2");
    await page.getByLabel("Initial capital (USD)").fill("10000");
    await page.getByRole("button", { name: "Create forward deployment" }).click();

    await expect(page.locator("text=Deployment created")).toBeVisible({ timeout: 15_000 });
    const codeText = await page.locator("code").first().innerText();
    const tokenMatch = codeText.match(/\/v1\/webhooks\/tradingview\/(\S+)/);
    expect(tokenMatch).not.toBeNull();
    const webhookToken = tokenMatch![1];

    // Navigate via the direct "View this deployment" link (not the list's
    // first row) -- router.refresh() after creation is async, and with many
    // prior deployments already in the list, "first row" can still be
    // showing the previous render at the moment this test clicks it.
    await page.getByRole("link", { name: "View this deployment" }).click();
    await expect(page).toHaveURL(/\/forward\/[0-9a-f-]+$/);

    const deploymentId = page.url().split("/forward/")[1];
    await expect(page.locator(".detail-header__title")).toContainText("Deployment");
    await expect(page.locator(".badge").filter({ hasText: "ACTIVE" })).toBeVisible();

    const symbol = await page.locator("tr", { has: page.locator("th", { hasText: "Symbol" }) }).locator("td").innerText();
    const timeframe = await page.locator("tr", { has: page.locator("th", { hasText: "Timeframe" }) }).locator("td").innerText();
    await expect(page.locator("text=No fills yet")).toBeVisible();

    const now = new Date();
    const signalResponse = await request.post(`${API_BASE_URL}/v1/webhooks/tradingview/${webhookToken}`, {
      data: {
        schema: "arf.signal.v1",
        deploymentId,
        strategyVersionId: SEEDED_STRATEGY_VERSION_ID,
        eventId: crypto.randomUUID(),
        eventType: "ENTRY_LONG",
        symbol,
        timeframe,
        barTime: now.toISOString(),
        sentAt: now.toISOString(),
        price: 100,
        quantityModel: "fixed",
        stopPrice: null,
        targetPrice: null,
      },
    });
    expect(signalResponse.status()).toBe(202);
    const signalBody = await signalResponse.json();
    expect(signalBody.status).toBe("accepted");

    // apps/worker-forward polls the outbox on its own interval (see its README) --
    // poll the "no equity yet" empty state via reload rather than sleeping a fixed
    // guess. (The header kv-table always has rows, so counting *any* kv-table row
    // would pass immediately -- this specifically waits on the equity empty state.)
    await expect
      .poll(
        async () => {
          await page.reload();
          return page.locator("text=No equity points yet").count();
        },
        { timeout: 20_000, intervals: [1000] },
      )
      .toBe(0);
    await expect(page.locator("text=No fills yet")).toHaveCount(0);

    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.locator(".badge").filter({ hasText: "PAUSED" })).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Complete" }).click();
    await expect(page.locator(".badge").filter({ hasText: "COMPLETED" })).toBeVisible({ timeout: 10_000 });
  });

  test("shows an empty state before any deployment exists for a fresh strategy", async ({ page }) => {
    await page.goto("/strategies");
    const cards = page.locator(".strategy-card");
    const count = await cards.count();
    if (count < 2) test.skip(true, "Needs a second seeded strategy with no forward deployments to check the empty state.");
    await cards.nth(1).click();
    await page.getByRole("link", { name: "Forward Test Monitor" }).click();
    await expect(page.locator("text=No forward deployments yet")).toBeVisible();
  });
});

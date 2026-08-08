import { expect, test } from "@playwright/test";

/**
 * CLAUDE.md section 21.3/21.4 golden path for Phase 16: Practice Arena ->
 * IDEA_SCOUT role -> seeded benchmark suite (infra/seed.ts) shows a
 * hidden and a visible task -> create a DRAFT prompt version -> mark it
 * CHALLENGER -> submit a practice run (this test knows the seeded hidden
 * task's expected output because it's the fixture's author, the same way
 * a benchmark's answer key is known internally even though apps/web never
 * renders it) -> real deterministic scoring via apps/api -> scorecard
 * updates -> promote the challenger over the seeded champion.
 */
test.describe("Practice Arena", () => {
  test("creates a challenger, scores a practice run, and promotes it over the seeded champion", async ({ page }) => {
    await page.goto("/practice");
    await expect(page.locator(".page-title")).toHaveText("Practice Arena");
    await page.getByRole("link", { name: "IDEA_SCOUT" }).click();

    await expect(page.locator(".detail-header__title")).toHaveText("IDEA_SCOUT");
    await expect(page.locator("text=Falsifiability triage")).toBeVisible();
    await expect(page.locator(".badge").filter({ hasText: "HIDDEN" })).toBeVisible();
    await expect(page.locator(".badge").filter({ hasText: "VISIBLE" })).toBeVisible();
    // The seeded champion (infra/seed.ts) is already APPROVED before this test does anything.
    await expect(page.locator(".badge").filter({ hasText: "APPROVED" }).first()).toBeVisible();

    const semanticVersion = `0.${Date.now()}.0-e2e`;
    await page.getByLabel("Semantic version").fill(semanticVersion);
    await page.getByLabel("Prompt text").fill("E2E challenger candidate for the Idea Scout role.");
    await page.getByRole("button", { name: "Create DRAFT prompt version" }).click();
    const promptTable = page.locator("#prompt-versions-table");
    await expect(promptTable).toContainText(semanticVersion, { timeout: 10_000 });

    const row = promptTable.locator("tr", { has: page.locator("td", { hasText: semanticVersion }) });
    await row.getByRole("button", { name: "Mark as challenger" }).click();
    await expect(row.locator(".badge")).toHaveText("CHALLENGER", { timeout: 10_000 });

    await page.getByLabel("Benchmark task").selectOption({ label: "Extract the falsifiable claim (hidden)" });
    await page.getByLabel("Prompt version").selectOption({ label: `${semanticVersion} (CHALLENGER)` });
    await page.getByLabel("Candidate output (JSON)").fill(JSON.stringify({ falsifiableClaim: "BTC funding rate mean-reverts within 8h when it exceeds 0.1%", testWindowHours: 8 }));
    await page.getByRole("button", { name: "Submit practice run" }).click();
    await expect(page.locator("text=Score: 1.0000")).toBeVisible({ timeout: 10_000 });

    const scorecardRow = page.locator("#scorecard-table tr", { has: page.locator("td", { hasText: semanticVersion }) });
    await expect(scorecardRow).toContainText("1.0000", { timeout: 10_000 });

    await row.getByRole("button", { name: "Promote" }).click();
    await expect(row.locator(".badge")).toHaveText("APPROVED", { timeout: 10_000 });
  });
});

import { expect, test, type Page } from "@playwright/test";

/**
 * 3.5.20: Research UX panels end-to-end.
 * Register -> workspace -> project -> IDE -> Research ->
 * create investigation -> Reports / Artifacts / Monitors / Branches panels
 * are mounted for the active session -> create a monitor via the panel ->
 * branch the investigation and see the clone listed + in the Navigator.
 * Fixtures only (test provider); no live keys required.
 */

async function fillSettled(locator: ReturnType<Page["getByLabel"]>, value: string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await locator.fill(value);
    try {
      await expect(locator).toHaveValue(value, { timeout: 5_000 });
      return;
    } catch {
      // Hydration reset the value; refill.
    }
  }
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
}

test("research panels (3.5.20): reports, monitors, artifacts, branches mount and act", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `panels3520-${stamp}@example.com`;
  const wsName = `Panels3520 WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await fillSettled(page.getByLabel(/name/i), "Panels User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click();
  await fillSettled(page.getByLabel(/new project name/i), "CRM Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await expect(page.getByText("CRM Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav.getByRole("button", { name: "Research", exact: true }).click();
  const workspace = page.getByLabel(/research workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/research navigator/i);
  const workbench = workspace.getByLabel(/research workbench/i);

  // ---- Create a minimal investigation ----
  await fillSettled(navigator.getByLabel(/research title/i), "Panels check market");
  await fillSettled(
    navigator.getByLabel(/research question/i),
    "Which CRM segments are underserved in India?",
  );
  await navigator.getByLabel(/research capability/i).selectOption("MARKET");
  await navigator.getByRole("button", { name: /create investigation/i }).click();
  await expect(workbench).toContainText("Panels check market", { timeout: 15_000 });

  // ---- 3.5.20 panels are mounted for the active session ----
  const reportsPanel = workbench.getByLabel(/synthesis reports/i);
  await expect(reportsPanel).toBeVisible({ timeout: 15_000 });
  await expect(reportsPanel).toContainText("No reports yet");

  const artifactsPanel = workbench.getByLabel(/research artifacts/i);
  await expect(artifactsPanel).toBeVisible();
  await expect(artifactsPanel.getByLabel(/workflow/i)).toBeVisible();

  const monitorsPanel = workbench.getByLabel(/continuous monitors/i);
  await expect(monitorsPanel).toBeVisible();
  await expect(monitorsPanel).toContainText("No monitors yet");

  const branchesPanel = workbench.getByLabel(/research branches/i);
  await expect(branchesPanel).toBeVisible();
  await expect(branchesPanel).toContainText("Branches (0)");

  // ---- Create a monitor through the panel ----
  await fillSettled(monitorsPanel.getByLabel(/topic/i), "Competitor pricing watch");
  await monitorsPanel.getByRole("button", { name: /add monitor/i }).click();
  await expect(monitorsPanel).toContainText("Competitor pricing watch", { timeout: 15_000 });
  await expect(monitorsPanel).toContainText("enabled");
  await expect(monitorsPanel.getByRole("button", { name: /check now/i }).first()).toBeVisible();

  // ---- Generate a report (limitations are stated, never silent) ----
  await reportsPanel.getByRole("button", { name: /generate report/i }).click();
  await expect(reportsPanel).toContainText(/limitation/i, { timeout: 30_000 });

  // ---- Branch the investigation (lean clone, no merge) ----
  await branchesPanel.getByRole("button", { name: /branch this investigation/i }).click();
  await expect(branchesPanel).toContainText("Branches (1)", { timeout: 15_000 });
  await expect(branchesPanel).toContainText("(branch)");
  // The clone shows up in the Navigator as its own investigation.
  await expect(navigator).toContainText("INVESTIGATION SESSIONS (2)", { timeout: 15_000 });
});

import { expect, test } from "@playwright/test";

// Wave 2 redesign (prototype_ui/html/workspace_list.html + workspace_home.html):
// shared AppFrame rail/topbar, real KPI counts, preserved form contracts.

async function signUp(page: import("@playwright/test").Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Redesign User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
}

test("workspace list: KPI counts, create, filter, rename, rail collapse", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  await signUp(page, email);

  await expect(page.getByRole("heading", { name: /workspace list/i })).toBeVisible();
  await expect(page.getByText("Team Workspaces")).toBeVisible();

  await page.getByLabel(/new workspace name/i).fill("Redesign Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await expect(page.getByRole("link", { name: /redesign workspace/i })).toBeVisible();

  // Real KPI: one active workspace for this fresh account.
  const activeKpi = page.locator("article", { hasText: "Active Workspaces" }).first();
  await expect(activeKpi).toContainText("1");

  // Filter search (AppFrame ⌘K target) hides non-matching rows.
  await page.getByLabel(/filter workspaces/i).fill("nomatch");
  await expect(page.getByRole("link", { name: /redesign workspace/i })).toHaveCount(0);
  await page.getByLabel(/filter workspaces/i).fill("");
  await expect(page.getByRole("link", { name: /redesign workspace/i })).toBeVisible();

  // Fix pass: rename is inline-edit behind the pencil button.
  await page.getByRole("button", { name: /rename redesign workspace/i }).click();
  await page.getByLabel(/rename redesign workspace/i).fill("Renamed Workspace");
  await page
    .getByRole("button", { name: /^rename$/i })
    .first()
    .click();
  await expect(page.getByRole("link", { name: /renamed workspace/i })).toBeVisible();

  // Rail: Workspaces is current; collapse/expand works.
  await expect(
    page
      .getByRole("navigation", { name: /workspace navigation/i })
      .getByRole("link", { name: /workspaces/i }),
  ).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: /collapse sidebar/i }).click();
  await expect(page.getByRole("button", { name: /expand sidebar/i })).toBeVisible();
  await page.getByRole("button", { name: /expand sidebar/i }).click();
  await expect(page.getByRole("button", { name: /collapse sidebar/i })).toBeVisible();
});

test("workspace home: header strip, project create+select, brain, artifact, KPIs", async ({
  page,
}) => {
  const email = `e2e-${Date.now()}@example.com`;
  await signUp(page, email);

  await page.getByLabel(/new workspace name/i).fill("Home Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /home workspace/i }).click();

  // Header strip shows the real workspace name.
  await expect(page.getByRole("heading", { name: /home workspace/i })).toBeVisible();

  // Create + select a project.
  await page.getByLabel(/new project name/i).fill("Home Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await expect(page.getByText(/home project/i).first()).toBeVisible();
  await page.getByRole("button", { name: /home project/i }).click();
  await expect(page.getByRole("link", { name: /open ide/i }).first()).toBeVisible();

  // Product Brain add flow preserved.
  await page.getByLabel(/entity type/i).selectOption("REQUIREMENT");
  await page.getByLabel(/entity title/i).fill("Redesign requirement");
  await page.getByLabel(/entity detail/i).fill("Users need the new dashboard.");
  await page.getByRole("button", { name: /add to product brain/i }).click();
  await expect(page.getByText(/redesign requirement/i)).toBeVisible();

  // Artifact create flow preserved.
  await page.getByLabel(/artifact title/i).fill("Redesign Spec");
  await page.getByLabel(/artifact content/i).fill("Dashboard spec body.");
  await page.getByRole("button", { name: /create artifact/i }).click();
  await expect(page.getByText(/redesign spec/i).first()).toBeVisible();

  // Real KPI counts reflect the created data.
  await expect(page.locator("article", { hasText: "Brain Entities" }).first()).toContainText("1");
  await expect(page.locator("article", { hasText: "Artifacts" }).first()).toContainText("1");
});

import { expect, test } from "@playwright/test";

// IDE Shell + Project Overview wave: command-centre chrome (breadcrumb,
// icon actions with preserved aria-labels, icon sidebar, tab strip),
// dark status bar, AI dock/bottom panel toggles, and the product_overview
// Overview tab (project health strip + real activity feed).

async function signUp(page: import("@playwright/test").Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Ide User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
}

async function openIde(
  page: import("@playwright/test").Page,
  workspaceName: string,
  projectName: string,
): Promise<string> {
  await page.getByLabel(/new workspace name/i).fill(workspaceName);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(workspaceName, "i") }).click();
  await page.getByLabel(/new project name/i).fill(projectName);
  await page.getByRole("button", { name: /create project/i }).click();
  await expect(page.getByText(new RegExp(projectName, "i")).first()).toBeVisible();
  await page
    .getByRole("link", { name: /^open ide$/i })
    .first()
    .click();
  await expect(page.locator("#ide-workspace-select")).toBeVisible({ timeout: 20000 });
  return page.url();
}

test("IDE chrome: breadcrumb, actions, sidebar, status bar, palette, bottom panel", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signUp(page, `e2e-${Date.now()}@example.com`);
  const url = await openIde(page, "Shell Workspace", "Shell Project");

  // TopBar: breadcrumb + preserved icon-action aria-labels.
  const breadcrumb = page.getByRole("navigation", { name: /breadcrumb/i });
  await expect(breadcrumb).toContainText("Shell Project");
  await expect(page.getByRole("button", { name: "Search. Open global search" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Commands. Open command palette" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Notifications, \d+ pending approvals/ }),
  ).toBeVisible();

  // Sidebar sections navigate to real tabs.
  const features = page.getByRole("navigation", { name: /feature navigation/i });
  await features.getByRole("button", { name: /^research$/i }).click();
  await expect(page.getByRole("tab", { name: /research/i })).toBeVisible();

  // Overview tab: health strip header + real counts + activity feed.
  await features.getByRole("button", { name: /^overview$/i }).click();
  await expect(
    page.getByRole("heading", { name: /shell project — project overview/i }),
  ).toBeVisible();
  await expect(page.getByText(/inbox ready/i)).toBeVisible();
  const activity = page.getByRole("region", { name: /project activity/i });
  await expect(activity.getByRole("heading", { name: /recent activity/i })).toBeVisible();

  // Status bar carries the same real signals.
  const statusBar = page.getByLabel("Status bar");
  await expect(statusBar).toContainText(/API:/);
  await expect(statusBar).toContainText(/Pending approvals:/);
  await expect(statusBar).toContainText(/Agent:/);

  // Command palette opens with Ctrl+K and closes with Escape.
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog", { name: /command palette/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: /command palette/i })).toHaveCount(0);

  // Notifications button opens the bottom activity panel; Close hides it.
  await page.getByRole("button", { name: /Notifications, \d+ pending approvals/ }).click();
  const bottom = page.getByRole("region", { name: /bottom panel/i });
  await expect(bottom).toBeVisible();
  await expect(bottom.getByRole("tab", { name: /activity history/i })).toBeVisible();
  // Dispatch directly: coordinate clicks on this button are swallowed by
  // the resize-handle row above the panel in the test viewport (the
  // button's own toggle logic is what this asserts).
  await page
    .getByRole("button", { name: /close bottom panel/i })
    .evaluate((el) => (el as HTMLButtonElement).click());
  await expect(bottom).toBeHidden();

  // Bad project id in a real workspace hits the not-found gate.
  const badUrl = url.replace(/\/projects\/[^/]+$/, "/projects/does-not-exist-123");
  await page.goto(badUrl);
  await expect(page.getByRole("heading", { name: /project not found/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /back to workspace/i })).toBeVisible();
});

test("anonymous IDE route redirects to login with callbackUrl", async ({ page }) => {
  // Wave 6: edge middleware bounces anonymous users to /login before the
  // IDE route renders (previously an in-page sign-in gate card).
  await page.goto("/workspace/some-workspace/projects/some-project");
  await expect(page).toHaveURL(/\/login\?callbackUrl=/, { timeout: 20_000 });
  expect(page.url()).toContain(
    "callbackUrl=%2Fworkspace%2Fsome-workspace%2Fprojects%2Fsome-project",
  );
  await expect(page.getByRole("heading", { name: /^login$/i })).toBeVisible();
});

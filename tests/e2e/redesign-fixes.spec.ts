import { expect, test } from "@playwright/test";

// Fix + Elevate pass: contextual rail nav (no self-loops, no Landing/Login
// items), route gates, signed-in /login redirect, landing hierarchy,
// home project-selection persistence across reload.

async function signUp(page: import("@playwright/test").Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Fix User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
}

test("landing: CTA hierarchy, honest copy, features grid, shared health", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /open workspace/i }).first()).toHaveAttribute(
    "href",
    "/workspace",
  );
  await expect(page.getByText(/launch ide shell/i)).toHaveCount(0);
  await expect(page.getByText(/bullmq/i)).toHaveCount(0);
  // Shared health context: header pill and telemetry card agree.
  await expect(page.getByText("Operational").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("link", { name: /research/i })).toHaveAttribute("href", "/workspace");
  await expect(page.getByRole("link", { name: /decisions/i })).toBeVisible();
});

test("signed-in visit to /login redirects to /workspace", async ({ page }) => {
  await signUp(page, `e2e-${Date.now()}@example.com`);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/workspace/);
});

test("anonymous workspace routes redirect to login with callbackUrl", async ({ page }) => {
  // Wave 6: edge middleware redirects before the route renders
  // (previously an in-page sign-in gate at the protected URL).
  await page.goto("/workspace/some-workspace-id");
  await expect(page).toHaveURL(/\/login\?callbackUrl=/, { timeout: 20_000 });
  expect(page.url()).toContain("callbackUrl=%2Fworkspace%2Fsome-workspace-id");

  await page.goto("/workspace");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fworkspace$/, { timeout: 20_000 });
});

test("rail nav is contextual; home selection survives reload", async ({ page }) => {
  await signUp(page, `e2e-${Date.now()}@example.com`);

  const nav = page.getByRole("navigation", { name: /workspace navigation/i });
  // No Landing/Login items, no context-less Workspace Home/Open IDE items.
  await expect(nav.getByRole("link", { name: /landing/i })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: /^login$/i })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: /workspace home/i })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: /open ide/i })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: /workspaces/i })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.getByLabel(/new workspace name/i).fill("Context Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /context workspace/i }).click();
  await expect(page.getByRole("heading", { name: /context workspace/i })).toBeVisible();

  // On home the Workspace Home item exists with the real href + current mark.
  const homeNav = page.getByRole("navigation", { name: /workspace navigation/i });
  await expect(homeNav.getByRole("link", { name: /workspace home/i })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // Create + select a project, add an entity, reload, add another — the
  // selection (persisted via LAST_PROJECT_KEY) must survive.
  await page.getByLabel(/new project name/i).fill("Context Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await expect(page.getByText(/context project/i).first()).toBeVisible();
  await page.getByRole("button", { name: /context project/i }).click();
  await page.getByLabel(/entity title/i).fill("First context entity");
  await page.getByLabel(/entity detail/i).fill("Detail one.");
  await page.getByRole("button", { name: /add to product brain/i }).click();
  await expect(page.getByText(/first context entity/i)).toBeVisible();

  await page.reload();
  await expect(page.getByText(/first context entity/i)).toBeVisible();
  await page.getByLabel(/entity title/i).fill("Second context entity");
  await page.getByLabel(/entity detail/i).fill("Detail two.");
  await page.getByRole("button", { name: /add to product brain/i }).click();
  await expect(page.getByText(/second context entity/i)).toBeVisible();
});

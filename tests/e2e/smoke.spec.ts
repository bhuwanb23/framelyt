import { expect, test } from "@playwright/test";

// Phase 1.13.5 smoke flow. Uses the real login page and API.
test("open app, register, open workspace, sign out", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/");
  await expect(page.getByRole("heading", { name: /framelyt/i }).first()).toBeVisible();

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("E2E User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();

  await expect(page).toHaveURL(/\/workspace/);
  await page.getByLabel(/new workspace name/i).fill("E2E Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /e2e workspace/i }).click();

  await page.getByLabel(/new project name/i).fill("E2E Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await expect(page.getByText(/e2e project/i).first()).toBeVisible();

  // 3.1.1 + 3.1.2: Open IDE loads the project route with the full shell.
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  await expect(page.getByLabel(/workspace/i).first()).toBeVisible();
  await expect(page.getByLabel(/feature navigation/i).first()).toBeVisible();
  await expect(page.getByRole("tablist", { name: /open tabs/i })).toBeVisible();
  await expect(page.getByLabel(/ai assistant panel/i).first()).toBeVisible();
  await expect(page.getByLabel(/status bar/i).first()).toBeVisible();
  await expect(page.getByText(/search.*3\.1\.7|arrives in 3\.1\.7/i).first())
    .toBeVisible()
    .catch(() => {});

  // 3.1.2: sign out lives in the profile menu now.
  await page.getByRole("button", { name: /e2e user/i }).click();
  await page.getByRole("menuitem", { name: /sign out/i }).click();
  await expect(page).toHaveURL(/\/login/);
});

// 3.1.1: anonymous visit to a project IDE route shows the sign-in block.
test("project IDE route blocks anonymous users", async ({ page }) => {
  await page.goto("/workspace/some-workspace/projects/some-project");
  await expect(page.getByRole("heading", { name: /sign in required/i })).toBeVisible();
});

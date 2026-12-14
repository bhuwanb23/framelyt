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

  // 3.1.1: Open IDE loads the project route with this project active.
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);
  await expect(page.getByText(/framelyt workspace/i)).toBeVisible();

  // Workspace shell sections and AI panel are present.
  await expect(page.getByText(/overview/i).first()).toBeVisible();
  await expect(page.getByText(/ask|agent/i).first()).toBeVisible();

  await page.getByRole("button", { name: /sign out/i }).click();
  await expect(page).toHaveURL(/\/login/);
});

// 3.1.1: anonymous visit to a project IDE route shows the sign-in block.
test("project IDE route blocks anonymous users", async ({ page }) => {
  await page.goto("/workspace/some-workspace/projects/some-project");
  await expect(page.getByRole("heading", { name: /sign in required/i })).toBeVisible();
});

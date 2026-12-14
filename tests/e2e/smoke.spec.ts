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

  // Workspace shell sections and AI panel are present.
  await expect(page.getByText(/overview/i).first()).toBeVisible();
  await expect(page.getByText(/ask|agent/i).first()).toBeVisible();

  await page.getByRole("button", { name: /sign out/i }).click();
  await expect(page).toHaveURL(/\/login/);
});

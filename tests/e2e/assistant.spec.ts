import { expect, test } from "@playwright/test";

test("assistant runs a permission-checked project query", async ({ page }) => {
  const email = `assistant-${Date.now()}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Assistant User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Assistant Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /assistant workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Assistant Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();

  const panel = page.getByLabel(/ai assistant panel/i);
  await expect(panel).toBeVisible();
  await panel.getByLabel(/chat input/i).fill("Find supporting research");
  await panel.getByRole("button", { name: /^send$/i }).click();
  await expect(panel.getByText(/Completed\./i)).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/fixed authorized steps/i)).toBeVisible();
});

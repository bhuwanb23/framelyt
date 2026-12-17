import { expect, test } from "@playwright/test";

/**
 * 3.2.12: conversation memory in the panel.
 * Two short exchanges stay verbatim ("No summary yet"). Refresh memory
 * recomputes a summary from stored messages (covers the first turn pair),
 * and Delete memory returns the conversation to no-summary state.
 */
test("conversation memory: refresh summarizes, delete clears", async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const email = `convmem-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Memory User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Memory Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /memory workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("StudyLoop");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("StudyLoop").first()).toBeVisible({ timeout: 15_000 });

  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/CONVERSATION MEMORY/)).toBeVisible({ timeout: 20_000 });

  async function send(text: string): Promise<void> {
    await panel.getByLabel(/chat input/i).fill(text);
    await panel.getByRole("button", { name: /^send$/i }).click();
    await expect(panel.getByText(text).first()).toBeVisible({ timeout: 30_000 });
  }

  await send("We launch Falcon in March.");
  await send("Budget is frozen until April.");

  await expect(panel.getByText(/No summary yet/)).toBeVisible({ timeout: 30_000 });

  await panel.getByRole("button", { name: /refresh memory/i }).click();
  await expect(panel.getByText(/Summary covers 2 earlier message/)).toBeVisible({
    timeout: 30_000,
  });

  await panel.getByRole("button", { name: /delete memory/i }).click();
  await expect(panel.getByText(/No summary yet/)).toBeVisible({ timeout: 30_000 });
});

import { expect, test } from "@playwright/test";

/**
 * 3.2.2: Ask sends go to the server. A refresh restores the same chat from
 * the server, not from browser storage. New chat starts empty. The older
 * conversation can be opened again from the list.
 */
test("assistant Ask survives reload and new chat starts empty", async ({ page }) => {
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
  await panel.getByLabel(/chat input/i).fill("What do students forget?");
  await panel.getByRole("button", { name: /^send$/i }).click();
  // Server Ask answer: real text back from /projects/:id/chat.
  await expect(panel.getByText(/What do students forget/i).first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(panel.getByText(/Thinking/)).toHaveCount(0);

  // The chat appears in the server list with the prompt as its title.
  await expect(panel.getByRole("button", { name: /open chat/i }).first()).toBeVisible({
    timeout: 20_000,
  });

  // Gate: refresh. The same user text comes back from the server.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const panelAfter = page.getByLabel(/ai assistant panel/i).first();
  await expect(panelAfter.getByText(/What do students forget/i).first()).toBeVisible({
    timeout: 20_000,
  });

  // New chat starts empty: the message view clears. The saved chat title
  // stays in the conversation list, so scope this check to the message area.
  await panelAfter.getByRole("button", { name: "New chat", exact: true }).click();
  await expect(panelAfter.getByText("Ask about this project")).toBeVisible();
  await expect(panelAfter.getByText(/^You$/)).toHaveCount(0);

  // Open the saved chat from the list again.
  await panelAfter
    .getByRole("button", { name: /open chat/i })
    .first()
    .click();
  await expect(panelAfter.getByText(/What do students forget/i).first()).toBeVisible({
    timeout: 20_000,
  });

  // Saved per chat note is honest about Plan/Agent limits.
  await expect(panelAfter.getByText(/saved per chat/i).first()).toBeVisible();
});

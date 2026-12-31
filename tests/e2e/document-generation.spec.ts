import { expect, test } from "@playwright/test";

/**
 * 3.4.6: AI document generation (fake test provider in this environment).
 * Explorer dialog -> prompt -> preview with assumptions/references ->
 * create -> rich editor opens with the generated structure.
 */
test("document generation: dialog preview then create opens editable document", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `docgen-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Doc Gen User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("DocGen Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /docgen workspace/i }).click();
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

  const explorer = page.getByLabel(/project explorer/i);
  // Two "Generate with AI" buttons exist (document + canvas groups);
  // the first is the document-generation entry point.
  await explorer
    .getByRole("button", { name: /generate with ai/i })
    .first()
    .click();

  const dialog = page.getByRole("dialog", { name: /generate document with ai/i });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog
    .getByLabel(/generation prompt/i)
    .fill("Create a complete PRD for our onboarding improvement initiative");
  await dialog.getByRole("button", { name: /generate preview/i }).click();

  // Preview surfaces structure, assumptions, and sources before saving.
  const preview = dialog.getByLabel(/generation preview/i);
  await expect(preview).toContainText("Problem", { timeout: 30_000 });
  await expect(preview).toContainText("Goals");
  await expect(dialog.getByText(/assumptions/i).first()).toBeVisible();

  await dialog.getByRole("button", { name: /^create document$/i }).click();

  const editorBody = page.locator(".tiptap.document-body");
  await expect(editorBody).toBeVisible({ timeout: 20_000 });
  await expect(editorBody).toContainText("Problem");
  await expect(editorBody).toContainText("Goals");

  // The generated document is a normal editable document.
  await editorBody.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Edited after generation.");
  await expect(page.getByLabel(/save status: saved/i)).toBeVisible({ timeout: 20_000 });
});

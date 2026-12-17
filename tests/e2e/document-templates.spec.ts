import { expect, test } from "@playwright/test";

/**
 * 3.4.5: document templates.
 * Picks the built-in PRD template in the explorer, fills its variable,
 * instantiates, and asserts the section structure lands in the editor
 * and survives autosave.
 */
test("document templates: picker preview, variables, instantiate, edit", async ({ page }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `doctmpl-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Doc Template User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("DocTmpl Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /doctmpl workspace/i }).click();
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
  const editorBody = page.locator(".tiptap.document-body");
  const savedLabel = page.getByLabel(/save status: saved/i);
  const titleInput = page.locator('input[id^="document-title-"]');

  // Template picker lists the built-in PRD with a section preview and
  // its declared variable input.
  const templateSelect = explorer.getByLabel(/document template/i);
  await expect
    .poll(async () => templateSelect.locator("option").count(), { timeout: 20_000 })
    .toBeGreaterThan(5);
  await templateSelect.selectOption({ label: "PRD" });
  const preview = explorer.getByLabel(/template preview/i);
  await expect(preview).toContainText("Problem");
  await expect(preview).toContainText("Success");
  await explorer.getByLabel(/template variable product_name/i).fill("StudyLoop");

  // Instantiate -> rich editor with the template structure.
  await explorer.getByRole("button", { name: /^new document$/i }).click();
  await expect(editorBody).toBeVisible({ timeout: 20_000 });
  await expect(titleInput).toHaveValue("PRD");
  await expect(editorBody).toContainText("Problem");
  await expect(editorBody).toContainText("Requirements");

  // Customize without losing structure; autosave settles.
  await editorBody.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Onboarding must cut setup time.");
  await expect(savedLabel).toBeVisible({ timeout: 20_000 });
  await expect(editorBody).toContainText("Success");
});

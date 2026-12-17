import { expect, test } from "@playwright/test";

/**
 * 3.4.4: IDE workspace integration for documents.
 * Explorer create (type picker) -> rich editor tab + Documents
 * breadcrumb -> rename via title input -> palette open + save ->
 * explorer duplicate (copy keeps its Document row) -> archive/restore.
 */
test("document workspace: explorer create, breadcrumb, palette, duplicate, archive/restore", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `docws-${stamp}@example.com`;
  const docTitle = `Workspace PRD ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Doc Workspace User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("DocWS Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /docws workspace/i }).click();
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
  // Explorer rows render title+status in one button; the exact
  // "Actions for <title>" button is the reliable row probe.
  const docActions = () =>
    explorer.getByRole("button", { name: `Actions for ${docTitle}`, exact: true }).first();

  // Explorer create flow (PRD is the default type).
  await explorer.getByLabel(/new document type/i).selectOption("PRD");
  await explorer.getByRole("button", { name: /^new document$/i }).click();
  await expect(editorBody).toBeVisible({ timeout: 20_000 });
  await expect(titleInput).toHaveValue(/untitled prd/i);

  // Breadcrumb: Project / Documents / <title>.
  const breadcrumb = page.getByLabel(/breadcrumb/i);
  await expect(breadcrumb).toContainText("Documents");

  // Rename via the editor title input; type body text; autosave settles.
  await titleInput.fill(docTitle);
  await editorBody.click();
  await page.keyboard.type("Launch plan body.");
  await expect(savedLabel).toBeVisible({ timeout: 20_000 });
  await expect(docActions()).toBeVisible({ timeout: 20_000 });

  // Explorer search finds the document.
  await explorer.getByLabel(/search in explorer/i).fill(String(stamp));
  await expect(docActions()).toBeVisible({ timeout: 15_000 });
  await explorer.getByLabel(/search in explorer/i).fill("");

  // Palette: open the document by its document command, then save via palette.
  await page.keyboard.press("Control+k");
  const paletteInput = page.getByLabel(/search commands/i);
  await expect(paletteInput).toBeVisible({ timeout: 10_000 });
  await paletteInput.fill(`Open document: ${docTitle}`);
  await expect(
    page.getByRole("option", { name: new RegExp(`Open document: ${docTitle}`) }),
  ).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press("Enter");
  await expect(editorBody).toBeVisible({ timeout: 15_000 });

  await editorBody.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" palette-check.");
  await page.keyboard.press("Control+k");
  await expect(paletteInput).toBeVisible({ timeout: 10_000 });
  await paletteInput.fill("Save document");
  await page.keyboard.press("Enter");
  await expect(savedLabel).toBeVisible({ timeout: 20_000 });

  // Duplicate through the explorer menu: the copy opens in the rich editor.
  await docActions().click();
  await explorer.getByRole("menuitem", { name: /^duplicate$/i }).click();
  // Both editors stay mounted; assert on values, not a single locator.
  await expect
    .poll(
      async () =>
        page
          .locator('input[id^="document-title-"]')
          .evaluateAll((els) =>
            els.some((el) => (el as HTMLInputElement).value.includes("(copy)")),
          ),
      { timeout: 20_000 },
    )
    .toBe(true);
  await expect(page.locator(".tiptap.document-body").last()).toContainText("Launch plan body.", {
    timeout: 20_000,
  });

  // Archive the original from the explorer, then restore it.
  await docActions().click();
  await explorer.getByRole("menuitem", { name: /^archive$/i }).click();
  await expect(docActions()).toBeHidden({ timeout: 20_000 });

  await explorer.getByLabel(/show archived/i).check();
  await expect(docActions()).toBeVisible({ timeout: 20_000 });
  await docActions().click();
  await explorer.getByRole("menuitem", { name: /^restore$/i }).click();
  await expect(docActions()).toBeVisible({ timeout: 20_000 });
  await explorer.getByLabel(/show archived/i).uncheck();
});

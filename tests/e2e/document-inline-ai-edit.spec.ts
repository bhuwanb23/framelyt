import { expect, test } from "@playwright/test";

/**
 * 3.4.7: inline AI editing (fake test provider in this environment).
 * Seeds a PRD via API, selects one paragraph in the rich editor,
 * asks AI from the bubble toolbar, reviews the staged suggestion,
 * accepts it, and asserts only the selected block changed.
 */
test("inline AI edit: select, suggest, accept applies only the selected block", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `docedit-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Doc Edit User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("DocEdit Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /docedit workspace/i }).click();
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
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const content = JSON.stringify({
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { id: "h-main", level: 2 },
        content: [{ type: "text", text: "Onboarding" }],
      },
      {
        type: "paragraph",
        attrs: { id: "p-main" },
        content: [{ type: "text", text: "Original paragraph." }],
      },
      {
        type: "paragraph",
        attrs: { id: "p-keep" },
        content: [{ type: "text", text: "Keep me unchanged." }],
      },
    ],
  });
  const created = await request.post(
    `http://localhost:4000/api/v1/projects/${projectId}/documents`,
    { headers, data: { documentType: "PRD", title: "Inline Edit PRD", content } },
  );
  expect(created.ok()).toBeTruthy();

  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const explorer = page.getByLabel(/project explorer/i);
  const docItem = explorer.getByText(/Inline Edit PRD/).first();
  await expect(docItem).toBeVisible({ timeout: 60_000 });
  await docItem.click();

  const editorBody = page.locator(".tiptap.document-body");
  await expect(editorBody).toBeVisible({ timeout: 20_000 });
  await expect(editorBody).toContainText("Original paragraph.");

  // Select the middle paragraph's line and ask AI from the bubble menu.
  await editorBody.getByText("Original paragraph.").click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await page.getByRole("button", { name: /ask ai about selection/i }).click();

  const panel = page.getByLabel(/ai edit suggestion/i);
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByLabel(/edited suggestion text 1/i)).toHaveValue(/Rewritten selection/, {
    timeout: 30_000,
  });
  await expect(panel).toContainText(/before: original paragraph/i);

  // Accept applies the staged suggestion; surrounding blocks survive.
  await panel.getByRole("button", { name: /accept suggestion/i }).click();
  await expect(editorBody).toContainText("Rewritten selection", { timeout: 20_000 });
  await expect(editorBody).toContainText("Onboarding");
  await expect(editorBody).toContainText("Keep me unchanged.");
  await expect(editorBody).not.toContainText("Original paragraph.");
});

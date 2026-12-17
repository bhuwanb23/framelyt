import { expect, test } from "@playwright/test";

/**
 * 3.4.3: Tiptap document editor foundation.
 * Seeds a PRD document via API, opens it in the IDE rich-text editor,
 * types + bolds + slash-inserts a heading + inserts a table, waits for
 * autosave, reloads and asserts recovery, then proves a stale save
 * surfaces the conflict banner without overwriting local text.
 */
test("document editor: rich text editing, autosave recovery, conflict banner", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `doced-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Doc Editor User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("DocEd Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /doced workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("StudyLoop");
  // Guard the hydration race: controlled input must hold the value
  // in React state before submit, or the POST never fires.
  await expect(page.getByLabel(/new project name/i)).toHaveValue("StudyLoop", {
    timeout: 15_000,
  });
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
    ],
  });
  const created = await request.post(
    `http://localhost:4000/api/v1/projects/${projectId}/documents`,
    { headers, data: { documentType: "PRD", title: "Onboarding PRD", content } },
  );
  expect(created.ok()).toBeTruthy();
  const artifactId = (await created.json()).artifactId as string;

  // The IDE mounted before the API seed, so reload to refresh lists,
  // then open the document from the explorer.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const explorer = page.getByLabel(/project explorer/i);
  const docItem = explorer.getByText(/Onboarding PRD/).first();
  await expect(docItem).toBeVisible({ timeout: 60_000 });
  await docItem.click();
  const editorBody = page.locator(".tiptap.document-body");
  await expect(editorBody).toBeVisible({ timeout: 20_000 });
  await expect(editorBody).toContainText("Original paragraph.");
  await expect(page.getByRole("button", { name: /^bold$/i })).toBeVisible();

  const savedLabel = page.getByLabel(/save status: saved/i);

  // Type, then bold everything; autosave should settle on Saved.
  await editorBody.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Extra sentence.");
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: /^bold$/i }).click();
  await expect(savedLabel).toBeVisible({ timeout: 20_000 });

  // Slash menu: insert a heading block.
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const slashMenu = page.getByRole("listbox", { name: /block menu/i });
  await expect(slashMenu).toBeVisible({ timeout: 10_000 });
  await page.keyboard.type("heading");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Slash Heading");
  await expect(editorBody).toContainText("Slash Heading");
  await expect(savedLabel).toBeVisible({ timeout: 20_000 });

  // Table via toolbar.
  await page.getByRole("button", { name: /insert table/i }).click();
  await expect(editorBody.locator("table")).toBeVisible({ timeout: 10_000 });
  await expect(savedLabel).toBeVisible({ timeout: 20_000 });

  // Reload: content recovered from the server.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const editorAfter = page.locator(".tiptap.document-body");
  await expect(editorAfter).toBeVisible({ timeout: 20_000 });
  await expect(editorAfter).toContainText("Extra sentence.");
  await expect(editorAfter).toContainText("Slash Heading");

  // Conflict: bump the server version, type locally, save with stale
  // version -> banner, local text preserved.
  const current = await request.get(`http://localhost:4000/api/v1/documents/${artifactId}`, {
    headers,
  });
  const currentVersion = (await current.json()).currentRevision as number;
  const bumped = await request.patch(`http://localhost:4000/api/v1/documents/${artifactId}`, {
    headers,
    data: { content, expectedVersion: currentVersion },
  });
  expect(bumped.ok()).toBeTruthy();
  await editorAfter.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" local-only edit");
  await page.keyboard.press("Control+s");
  await expect(page.getByText(/changed since you loaded it/i)).toBeVisible({ timeout: 20_000 });
  await expect(editorAfter).toContainText("local-only edit");
});

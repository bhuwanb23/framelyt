import { expect, test, type Page, type APIRequestContext } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * 3.4.17–3.4.18: document export/import and advanced editing
 * (find & replace, focus mode, branches). Seeds via API, drives the
 * real editor UI.
 */

async function fillSettled(locator: ReturnType<Page["getByLabel"]>, value: string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await locator.fill(value);
    try {
      await expect(locator).toHaveValue(value, { timeout: 5_000 });
      return;
    } catch {
      // Hydration reset the value; refill.
    }
  }
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
}

async function setupProject(
  page: Page,
  stamp: number,
  workspaceName: string,
): Promise<{ projectId: string; headers: Record<string, string> }> {
  const email = `expadv-${stamp}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await fillSettled(page.getByLabel(/name/i), "Export Advanced User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), workspaceName);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(workspaceName, "i") }).click();
  await fillSettled(page.getByLabel(/new project name/i), "ExpAdv Project");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("ExpAdv Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  return { projectId, headers };
}

async function openDocument(page: Page, title: string): Promise<void> {
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText(new RegExp(title)).first().click();
  await expect(page.locator(".tiptap.document-body")).toBeVisible({ timeout: 30_000 });
}

async function seedDocument(
  request: APIRequestContext,
  headers: Record<string, string>,
  projectId: string,
  title: string,
  content: string,
  documentType = "CUSTOM",
): Promise<string> {
  const created = await request.post(
    `http://localhost:4000/api/v1/projects/${projectId}/documents`,
    { headers, data: { documentType, title, content } },
  );
  expect(created.ok()).toBeTruthy();
  return (await created.json()).artifactId as string;
}

function docJson(content: unknown[]): string {
  return JSON.stringify({ type: "doc", content });
}

test("3.4.17: export downloads Markdown; importing a .md file creates a readable document", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now() + 1700;
  const { projectId, headers } = await setupProject(page, stamp, "Export WS");

  await seedDocument(
    request,
    headers,
    projectId,
    "Exportable Doc",
    docJson([
      {
        type: "heading",
        attrs: { id: "h-1", level: 1 },
        content: [{ type: "text", text: "Exportable Heading" }],
      },
      {
        type: "paragraph",
        attrs: { id: "p-1" },
        content: [{ type: "text", text: "Export body text." }],
      },
    ]),
  );
  await openDocument(page, "Exportable Doc");

  // Export (default format = markdown) triggers a real download.
  const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
  await page.getByRole("button", { name: /^export$/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.md$/);
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const exportedMd = readFileSync(downloadPath!, "utf-8");
  expect(exportedMd).toContain("# Exportable Heading");
  expect(exportedMd).toContain("Export body text.");

  // Import a markdown file; the new document opens in the editor.
  await page.getByLabel(/import file/i).setInputFiles({
    name: "Imported Note.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Imported Heading\n\nBody text here.\n", "utf-8"),
  });
  // Both tabs stay mounted (inactive hidden); assert on the visible editor.
  const editorBody = page.locator(".tiptap.document-body:visible");
  await expect(editorBody).toContainText("Imported Heading", { timeout: 30_000 });
  await expect(editorBody).toContainText("Body text here.");
});

test("3.4.18: find & replace persists, focus toggle hides chrome, branch compare shows differences", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now() + 1800;
  const { projectId, headers } = await setupProject(page, stamp, "Advanced WS");

  const docId = await seedDocument(
    request,
    headers,
    projectId,
    "Advanced Doc",
    docJson([
      {
        type: "heading",
        attrs: { id: "h-1", level: 1 },
        content: [{ type: "text", text: "Advanced Heading" }],
      },
      {
        type: "paragraph",
        attrs: { id: "p-1" },
        content: [{ type: "text", text: "alpha alpha gamma" }],
      },
    ]),
  );
  await openDocument(page, "Advanced Doc");
  const editorBody = page.locator(".tiptap.document-body:visible");
  await expect(editorBody).toContainText("alpha alpha gamma");

  // Find & replace: highlights matches, Replace all rewrites + autosaves.
  await page.getByRole("button", { name: /find & replace/i }).click();
  const findRegion = page.getByRole("region", { name: /find and replace/i });
  await expect(findRegion).toBeVisible();
  await fillSettled(page.getByLabel("Find text"), "alpha");
  await expect(findRegion).toContainText(/of 2/);
  // Both matches highlighted: one plain match class + the current-match class.
  await expect(
    page.locator(
      ".tiptap.document-body:visible .doc-find-match, .tiptap.document-body:visible .doc-find-current",
    ),
  ).toHaveCount(2);
  await fillSettled(page.getByLabel("Replace with"), "beta");
  await page.getByRole("button", { name: /replace all/i }).click();
  await expect(editorBody).toContainText("beta beta gamma");

  // Wait until the autosave landed server-side, then reload + reopen.
  await expect
    .poll(
      async () => {
        const res = await request.get(`http://localhost:4000/api/v1/documents/${docId}`, {
          headers,
        });
        const body = (await res.json()) as { content: string };
        return body.content.includes("beta beta gamma");
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  await openDocument(page, "Advanced Doc");
  await expect(page.locator(".tiptap.document-body:visible")).toContainText("beta beta gamma");

  // Focus mode hides the formatting toolbar; toggling restores it.
  // Scope to the Editor region: the collab dock has its own Focus mode toggle.
  const editorRegion = page.getByRole("region", { name: "Editor" });
  await editorRegion.getByRole("button", { name: /focus mode/i }).click();
  await expect(page.getByRole("button", { name: /heading 1/i })).toBeHidden();
  await editorRegion.getByRole("button", { name: /focus mode/i }).click();
  await expect(page.getByRole("button", { name: /heading 1/i })).toBeVisible();

  // Branches: create via UI, edit the branch via API, compare read-only.
  await page.getByRole("button", { name: /^branches/i }).click();
  await fillSettled(page.getByLabel(/branch name/i), "e2e-branch");
  await page.getByRole("button", { name: /new branch/i }).click();
  const branchesRegion = page.getByRole("region", { name: /document branches/i });
  await expect(branchesRegion).toContainText("e2e-branch", { timeout: 15_000 });

  const branchesRes = await request.get(
    `http://localhost:4000/api/v1/documents/${docId}/branches`,
    {
      headers,
    },
  );
  const branches = (await branchesRes.json()) as Array<{ artifactId: string; branchName: string }>;
  const branch = branches.find((b) => b.branchName === "e2e-branch");
  expect(branch).toBeTruthy();

  const branchDocRes = await request.get(
    `http://localhost:4000/api/v1/documents/${branch!.artifactId}`,
    { headers },
  );
  const branchDoc = (await branchDocRes.json()) as { currentRevision: number };
  const patchRes = await request.patch(
    `http://localhost:4000/api/v1/documents/${branch!.artifactId}`,
    {
      headers,
      data: {
        content: docJson([
          {
            type: "heading",
            attrs: { id: "h-1", level: 1 },
            content: [{ type: "text", text: "Advanced Heading" }],
          },
          {
            type: "paragraph",
            attrs: { id: "p-1" },
            content: [{ type: "text", text: "Branch edited line." }],
          },
        ]),
        expectedVersion: branchDoc.currentRevision,
      },
    },
  );
  expect(patchRes.ok()).toBeTruthy();

  await page.getByRole("button", { name: /compare e2e-branch/i }).click();
  const compareRegion = page.getByRole("region", { name: /branch compare/i });
  await expect(compareRegion).toBeVisible({ timeout: 15_000 });
  await expect(compareRegion).toContainText("modified");
  await expect(compareRegion).toContainText("Branch edited line.");
  await expect(compareRegion).toContainText("beta beta gamma");
});

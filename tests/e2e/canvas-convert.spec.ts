import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(
  page: Page,
): Promise<{ projectId: string; workspaceId: string; headers: Record<string, string> }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Convert Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`convert-${tag}@test.io`);
  await page
    .getByLabel(/password/i)
    .first()
    .fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const ws = (await (
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Convert WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Convert Project ${tag}`, slug: `convert-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id, headers };
}

async function seedDocument(
  request: APIRequestContext,
  headers: Record<string, string>,
  projectId: string,
  title: string,
): Promise<string> {
  const content = JSON.stringify({
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { id: "h-1", level: 2 },
        content: [{ type: "text", text: "Booking requirements" }],
      },
      {
        type: "paragraph",
        attrs: { id: "p-1" },
        content: [
          {
            type: "text",
            text: "Users search for doctors, then book an appointment. Payment follows booking.",
          },
        ],
      },
    ],
  });
  const created = await request.post(`${API}/projects/${projectId}/documents`, {
    headers,
    data: { documentType: "PRD", title, content },
  });
  expect(created.ok()).toBeTruthy();
  return (await created.json()).artifactId as string;
}

const seedFlowDocument = {
  schemaVersion: 1,
  elements: [
    {
      id: "n-start",
      type: "node",
      position: { x: 40, y: 40 },
      content: { label: "Start", nodeKind: "START" },
    },
    {
      id: "n-book",
      type: "node",
      position: { x: 340, y: 40 },
      content: { label: "Book appointment", nodeKind: "PROCESS" },
    },
    {
      id: "n-end",
      type: "node",
      position: { x: 640, y: 40 },
      content: { label: "Done", nodeKind: "END" },
    },
  ],
  connections: [
    {
      id: "c1",
      fromElementId: "n-start",
      toElementId: "n-book",
      kind: "CURVED",
      style: "SOLID",
      startArrow: "NONE",
      endArrow: "ARROW",
    },
    {
      id: "c2",
      fromElementId: "n-book",
      toElementId: "n-end",
      kind: "CURVED",
      style: "SOLID",
      startArrow: "NONE",
      endArrow: "ARROW",
    },
  ],
};

test("3.6.13: user flow converts to a user-stories document with provenance", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId, headers } = await setupProject(page);

  const created = await request.post(`${API}/projects/${projectId}/canvases`, {
    headers,
    data: { title: "Booking User Flow", canvasType: "USER_FLOW", document: seedFlowDocument },
  });
  expect(created.ok()).toBeTruthy();

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText("Booking User Flow").first().click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Open conversion" }).click();
  const dialog = page.getByLabel("Convert canvas to document");
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole("button", { name: "Preview conversion" }).click();
  await expect(dialog.getByLabel("Conversion preview")).toContainText(
    "Converted from the selected canvas elements.",
    { timeout: 20_000 },
  );
  await dialog.getByRole("button", { name: "Create converted document" }).click();

  // The document exists in the project with the conversion title.
  await expect
    .poll(
      async () => {
        const res = await request.get(`${API}/projects/${projectId}/documents`, { headers });
        const rows = (await res.json()) as Array<{ title: string }>;
        return rows.some((row) => row.title === "Converted draft (fake AI)");
      },
      { timeout: 20_000 },
    )
    .toBe(true);
});

test("3.6.14: document converts to a diagram with explicit/inferred/missing provenance", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId, headers } = await setupProject(page);
  await seedDocument(request, headers, projectId, "Booking PRD");

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText("Booking PRD").first().click();
  const body = page.locator(".tiptap.document-body");
  await expect(body).toBeVisible({ timeout: 30_000 });
  await body.click();
  await page.getByRole("button", { name: "Convert to diagram" }).click();

  const dialog = page.getByLabel("Convert document to diagram");
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole("button", { name: "Preview diagram conversion" }).click();
  await expect(dialog.getByLabel("Relationship provenance")).toContainText(/Explicit/, {
    timeout: 20_000,
  });
  await expect(dialog.getByLabel("Relationship provenance")).toContainText(/Inferred: 1/);
  await expect(dialog.getByLabel("Relationship provenance")).toContainText(/Missing: 1/);

  await dialog.getByRole("button", { name: "Create diagram from document" }).click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/Element node/)).toHaveCount(3, { timeout: 15_000 });
});

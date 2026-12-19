import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(
  page: Page,
): Promise<{ projectId: string; workspaceId: string; headers: Record<string, string> }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel(/name/i).first().fill(`Comment Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`comments-${tag}@test.io`);
  await page
    .getByLabel(/password/i)
    .first()
    .fill("TestPass123!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const ws = (await (
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Com WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Com Project ${tag}`, slug: `com-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id, headers };
}

const flowDoc = {
  schemaVersion: 1,
  elements: [
    {
      id: "n-1",
      type: "node",
      position: { x: 40, y: 60 },
      content: { label: "Start booking", nodeKind: "START" },
    },
    {
      id: "n-2",
      type: "node",
      position: { x: 320, y: 60 },
      content: { label: "Confirm booking", nodeKind: "END" },
    },
  ],
  connections: [
    {
      id: "c-1",
      fromElementId: "n-1",
      toElementId: "n-2",
      kind: "CURVED",
      style: "SOLID",
      startArrow: "NONE",
      endArrow: "ARROW",
    },
  ],
};

test("3.6.16: anchored comment, threaded reply, resolve, activity feed", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId, headers } = await setupProject(page);
  const created = await request.post(`${API}/projects/${projectId}/canvases`, {
    headers,
    data: { title: "Commented Flow", canvasType: "USER_FLOW", document: flowDoc },
  });
  expect(created.ok()).toBeTruthy();
  const canvasId = ((await created.json()) as { id: string }).id;

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText("Commented Flow").first().click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });

  // Select the first node, then comment anchored to it.
  await page
    .getByLabel(/Element node/)
    .first()
    .click();
  await page.getByRole("button", { name: "Open canvas comments" }).click();
  const panel = page.getByRole("complementary", { name: "Canvas comments" });
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(panel).toContainText(/Commenting on: Start booking/);
  await panel.getByLabel("Comment text").fill("Should confirmation be instant?");
  await panel.getByRole("button", { name: "Post comment" }).click();
  await expect(panel).toContainText("Should confirmation be instant?", { timeout: 15_000 });

  // Threaded reply.
  await panel.getByRole("button", { name: "Reply" }).first().click();
  await panel.getByLabel("Reply text").fill("Yes — after payment succeeds.");
  await panel.getByRole("button", { name: "Post reply" }).click();
  await expect(panel).toContainText("Yes — after payment succeeds.", { timeout: 15_000 });

  // Resolve, then hide resolved threads.
  await panel.getByRole("button", { name: "Resolve" }).first().click();
  await expect(panel).toContainText("Resolved", { timeout: 15_000 });
  await panel.getByLabel(/Show resolved/).uncheck();
  await expect(panel).toContainText("No comments yet.");

  // Activity tab reads the audit stream.
  await panel.getByRole("button", { name: "Activity" }).click();
  await expect(panel).toContainText("canvas.commented", { timeout: 15_000 });

  // Server truth: thread persisted with nesting.
  const comments = (await (
    await request.get(`${API}/canvases/${canvasId}/comments`, { headers })
  ).json()) as Array<{ body: string; replies?: unknown[]; resolvedAt: string | null }>;
  expect(comments).toHaveLength(1);
  expect(comments[0]?.replies).toHaveLength(1);
  expect(comments[0]?.resolvedAt).not.toBeNull();
});

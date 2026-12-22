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
  await page.getByLabel(/name/i).first().fill(`UX Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`ux-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `UX WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `UX Project ${tag}`, slug: `ux-${tag}` },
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
      position: { x: 900, y: 60 },
      content: { label: "Find a doctor", nodeKind: "START" },
    },
    {
      id: "n-2",
      type: "node",
      position: { x: 200, y: 240 },
      content: { label: "Pick a time", nodeKind: "PROCESS" },
    },
    {
      id: "n-3",
      type: "node",
      position: { x: 520, y: 420 },
      content: { label: "Booking confirmed", nodeKind: "END" },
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
    {
      id: "c-2",
      fromElementId: "n-2",
      toElementId: "n-3",
      kind: "CURVED",
      style: "SOLID",
      startArrow: "NONE",
      endArrow: "ARROW",
    },
  ],
};

test("3.6.20: search cycling, selection-bar align, focus and presentation modes", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId, headers } = await setupProject(page);
  const created = await request.post(`${API}/projects/${projectId}/canvases`, {
    headers,
    data: { title: "UX Flow", canvasType: "USER_FLOW", document: flowDoc },
  });
  expect(created.ok()).toBeTruthy();
  const canvasId = ((await created.json()) as { id: string }).id;

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText("UX Flow").first().click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });

  // Search-in-canvas: typing a label and pressing Next selects the match.
  await page.getByLabel("Search canvas").fill("Pick a time");
  await expect(page.getByRole("button", { name: /Next search match/ })).toContainText("(1)");
  await page.getByRole("button", { name: "Next search match" }).click();
  const bar = page.getByRole("toolbar", { name: "Selection actions" });
  await expect(bar).toBeVisible({ timeout: 10_000 });

  // Multi-select with Shift, align left, verify server-side positions lock.
  // Fit first so every node is inside the viewport for a real mouse click.
  await page.getByLabel("Fit to content").click();
  await page.waitForTimeout(400);
  const firstNode = page.getByLabel(/Element node/).first();
  const box = await firstNode.boundingBox();
  if (!box) throw new Error("first node has no bounding box");
  await page.keyboard.down("Shift");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.up("Shift");
  await bar.getByRole("button", { name: "Align left" }).click();
  await expect
    .poll(
      async () => {
        const dto = (await (
          await request.get(`${API}/canvases/${canvasId}`, { headers })
        ).json()) as {
          document: { elements: Array<{ id: string; position: { x: number } }> };
        };
        const byId = new Map(dto.document.elements.map((e) => [e.id, e.position.x]));
        return byId.get("n-1") === byId.get("n-2");
      },
      { timeout: 25_000 },
    )
    .toBe(true);

  // Focus mode hides the inspector; presenting shows the exit affordance.
  await page.getByRole("button", { name: "Toggle focus mode" }).click();
  await expect(page.getByLabel("Element inspector")).toHaveCount(0);
  await page.getByRole("button", { name: "Toggle focus mode" }).click();
  await expect(page.getByLabel("Element inspector")).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Toggle presentation mode" }).click();
  await expect(page.getByRole("button", { name: "Exit presentation" })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Exit presentation" }).click();
  await expect(page.getByRole("button", { name: "Open canvas history" })).toBeVisible({
    timeout: 15_000,
  });
});

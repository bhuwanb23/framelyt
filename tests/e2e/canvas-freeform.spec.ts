import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(page: Page): Promise<string> {
  const tag = uniq();
  await page.goto(`${WEB}/register`);
  await page.getByLabel("Name", { exact: true }).fill(`Canvas Tester ${tag}`);
  await page.getByLabel("Email", { exact: true }).fill(`canvas-${tag}@test.io`);
  await page.getByLabel("Password", { exact: true }).fill("canvas-pass-123");
  await page.getByRole("button", { name: /^create account/i }).click();
  await page.waitForURL("**/workspaces/**");
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const wsRes = await page.request.post(`${API}/workspaces`, {
    headers,
    data: { name: `Canvas WS ${tag}` },
  });
  expect(wsRes.ok()).toBeTruthy();
  const ws = (await wsRes.json()) as { id: string };
  const projRes = await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
    headers,
    data: { name: `Canvas Project ${tag}`, slug: `canvas-${tag}` },
  });
  expect(projRes.ok()).toBeTruthy();
  const project = (await projRes.json()) as { id: string };
  return project.id;
}

test("freeform canvas: create, edit, autosave, reload persistence", async ({ page, request }) => {
  const projectId = await setupProject(page);
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const created = await request.post(`${API}/projects/${projectId}/canvases`, {
    headers,
    data: { title: "Brainstorm Board", canvasType: "FREEFORM" },
  });
  expect(created.ok()).toBeTruthy();
  const canvas = (await created.json()) as { artifactId: string; currentRevision: number };
  expect(canvas.currentRevision).toBe(1);

  await page.goto(`${WEB}/projects/${projectId}`);
  const canvasTitle = page.getByText("Brainstorm Board", { exact: true }).first();
  await expect(canvasTitle).toBeVisible({ timeout: 20_000 });
  await canvasTitle.click();
  await expect(page.getByLabel("Canvas studio")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Freeform canvas")).toBeVisible();

  await page.getByRole("button", { name: "Add sticky note" }).click();
  await expect(page.getByLabel(/Element sticky/)).toBeVisible();
  await page.getByRole("button", { name: "Add shape" }).click();
  await expect(page.getByLabel(/Element shape/)).toBeVisible();

  // Drag the sticky note.
  const sticky = page.getByLabel(/Element sticky/).first();
  const sBox = await sticky.boundingBox();
  expect(sBox).not.toBeNull();
  await page.mouse.move(sBox!.x + 30, sBox!.y + 30);
  await page.mouse.down();
  await page.mouse.move(sBox!.x + 120, sBox!.y + 90, { steps: 8 });
  await page.mouse.up();

  // Draw a freehand stroke.
  await page.getByRole("button", { name: "Draw" }).click();
  const stage = page.getByLabel("Freeform canvas");
  const stageBox = await stage.boundingBox();
  expect(stageBox).not.toBeNull();
  await page.mouse.move(stageBox!.x + 60, stageBox!.y + 300);
  await page.mouse.down();
  await page.mouse.move(stageBox!.x + 180, stageBox!.y + 340, { steps: 10 });
  await page.mouse.move(stageBox!.x + 260, stageBox!.y + 300, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByLabel(/Element draw/)).toBeVisible();

  // Connect sticky -> shape with the connector tool.
  await page.getByRole("button", { name: "Connect" }).click();
  const shape = page.getByLabel(/Element shape/).first();
  const shapeBox = await shape.boundingBox();
  expect(shapeBox).not.toBeNull();
  await page.mouse.click(sBox!.x + 40, sBox!.y + 40);
  await page.mouse.click(shapeBox!.x + 40, shapeBox!.y + 40);
  await expect(page.getByLabel(/Connection/)).toBeVisible();

  // Autosave converges on a saved revision.
  await expect(page.getByRole("status").filter({ hasText: /Saved revision/ })).toBeVisible({
    timeout: 20_000,
  });

  // Reload: canvas reopens with the same elements (tab restore or explorer).
  await page.reload();
  await expect(page.getByLabel("Canvas studio")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/Element sticky/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/Element shape/)).toBeVisible();
  await expect(page.getByLabel(/Element draw/)).toBeVisible();
  await expect(page.getByLabel(/Connection/)).toBeVisible();
});

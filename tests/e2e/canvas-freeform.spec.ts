import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(page: Page): Promise<{ projectId: string; workspaceId: string }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill(`Canvas Tester ${tag}`);
  await page.getByLabel(/email/i).fill(`canvas-${tag}@test.io`);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });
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
  return { projectId: project.id, workspaceId: ws.id };
}

test("freeform canvas: create, edit, autosave, reload persistence", async ({ page, request }) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId } = await setupProject(page);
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

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  const canvasTitle = page.getByRole("button", { name: /^Brainstorm Board/ }).first();
  await expect(canvasTitle).toBeVisible({ timeout: 20_000 });
  await canvasTitle.click();
  await expect(page.getByLabel("Canvas studio")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Freeform canvas")).toBeVisible();

  await page.getByRole("button", { name: "Add sticky note" }).click();
  await expect(page.getByLabel(/Element sticky/)).toBeVisible();
  await page.getByRole("button", { name: "Add shape" }).click();
  await expect(page.getByLabel(/Element shape/)).toBeVisible();

  // Draw a freehand stroke in clear space below-left of the spawns.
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

  // Move the (auto-selected) shape clear of the sticky via keyboard
  // nudges: spawn positions overlap and the shape renders on top, which
  // would swallow sticky clicks during connect. Shift+Arrow = 10px.
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page
    .getByLabel(/Element shape/)
    .first()
    .focus();
  for (let i = 0; i < 25; i++) await page.keyboard.press("Shift+ArrowLeft");
  for (let i = 0; i < 18; i++) await page.keyboard.press("Shift+ArrowDown");
  await page.waitForTimeout(400);

  // Connect sticky -> shape with the connector tool.
  await page.getByRole("button", { name: "Connect" }).click();
  const shape = page.getByLabel(/Element shape/).first();
  const shapeBox = await shape.boundingBox();
  expect(shapeBox).not.toBeNull();
  const stickyNow = await page
    .getByLabel(/Element sticky/)
    .first()
    .boundingBox();
  expect(stickyNow).not.toBeNull();
  // Click a point that actually hits the element: overlay controls
  // (zoom cluster/minimap) can cover an element's center depending on
  // the fitted viewport, so probe candidate points first.
  const clickElementHit = async (
    box: { x: number; y: number; width: number; height: number },
    elementId: string,
  ) => {
    const fractions: Array<[number, number]> = [
      [0.5, 0.5],
      [0.25, 0.5],
      [0.75, 0.5],
      [0.5, 0.25],
      [0.5, 0.75],
      [0.15, 0.15],
      [0.85, 0.15],
      [0.15, 0.85],
      [0.85, 0.85],
    ];
    for (const [fx, fy] of fractions) {
      const x = box.x + box.width * fx;
      const y = box.y + box.height * fy;
      const hitId = await page.evaluate(
        ({ x, y }) =>
          document
            .elementFromPoint(x, y)
            ?.closest?.("[data-element-id]")
            ?.getAttribute("data-element-id") ?? null,
        { x, y },
      );
      if (hitId === elementId) {
        await page.mouse.click(x, y);
        return;
      }
    }
    throw new Error(`no hit point found for element ${elementId}`);
  };
  const stickyId = await page
    .getByLabel(/Element sticky/)
    .first()
    .getAttribute("data-element-id");
  const shapeId = await shape.getAttribute("data-element-id");
  expect(stickyId).toBeTruthy();
  expect(shapeId).toBeTruthy();
  await clickElementHit(stickyNow!, stickyId!);
  await clickElementHit(shapeBox!, shapeId!);
  await expect(page.getByLabel(/Connection/)).toBeVisible();

  // Autosave converges on a saved revision.
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /Saved revision/ })
      .first(),
  ).toBeVisible({ timeout: 20_000 });

  // Reload: canvas reopens with the same elements (tab restore or explorer).
  await page.reload();
  const studioAfterReload = page.getByLabel("Canvas studio");
  if (!(await studioAfterReload.isVisible().catch(() => false))) {
    await page
      .getByRole("button", { name: /^Brainstorm Board/ })
      .first()
      .click();
  }
  await expect(studioAfterReload).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/Element sticky/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/Element shape/)).toBeVisible();
  await expect(page.getByLabel(/Element draw/)).toBeVisible();
  await expect(page.getByLabel(/Connection/)).toBeVisible();
});

import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(page: Page): Promise<{ projectId: string; workspaceId: string }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Elements Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`elements-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Elements WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Elements Project ${tag}`, slug: `elements-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id };
}

test("elements: palette placement, typed connector edit, product-card snapshot, drag-in, persistence", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId } = await setupProject(page);
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const created = await request.post(`${API}/projects/${projectId}/canvases`, {
    headers,
    data: { title: "Elements Board", canvasType: "FREEFORM" },
  });
  expect(created.ok()).toBeTruthy();

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await page
    .getByRole("button", { name: /^Elements Board/ })
    .first()
    .click();
  await expect(page.getByLabel("Freeform canvas")).toBeVisible({ timeout: 20_000 });

  // Open the elements palette and place the basics.
  await page.getByRole("button", { name: "Elements palette" }).click();
  await expect(page.getByLabel("Elements palette panel")).toBeVisible();
  await page.getByRole("button", { name: "Place sticky" }).click();
  await expect(page.getByLabel(/Element sticky/)).toHaveCount(1);
  await page.getByRole("button", { name: "Place rectangle" }).click();
  await expect(page.getByLabel(/Element shape/)).toHaveCount(1);

  // Close the palette so the stage is wide enough for coordinate
  // clicks, separate the rectangle down-left, then connect.
  await page.getByRole("button", { name: "Elements palette" }).click();
  await page
    .getByLabel(/Element shape/)
    .first()
    .focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press("Shift+ArrowLeft");
  for (let i = 0; i < 12; i++) await page.keyboard.press("Shift+ArrowDown");
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Connect" }).click();
  const stickyBox = await page
    .getByLabel(/Element sticky/)
    .first()
    .boundingBox();
  const shapeBox = await page
    .getByLabel(/Element shape/)
    .first()
    .boundingBox();
  expect(stickyBox).not.toBeNull();
  expect(shapeBox).not.toBeNull();
  await page.mouse.click(stickyBox!.x + stickyBox!.width / 2, stickyBox!.y + stickyBox!.height / 2);
  await page.mouse.click(shapeBox!.x + shapeBox!.width / 2, shapeBox!.y + shapeBox!.height / 2);
  await expect(page.getByLabel(/Connection/)).toHaveCount(1);

  // Select the connector (dispatch pointerdown on its hit path) and
  // restyle it in the inspector: dashed + elbow routing.
  await page.evaluate(() => {
    const path = document.querySelector("[data-connection-id]");
    path?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
  });
  await expect(page.getByLabel("Connector editor")).toBeVisible({ timeout: 10_000 });
  await page.getByLabel("Connector style").selectOption("DASHED");
  await page.getByLabel("Connector routing").selectOption("ELBOW");
  await expect(page.locator('path[stroke-dasharray="7 5"]')).toHaveCount(1);

  // Advanced + remaining basics from the palette.
  await page.getByRole("button", { name: "Elements palette" }).click();
  await page.getByRole("button", { name: "Place ellipse" }).click();
  await page.getByRole("button", { name: "Place diamond" }).click();
  await expect(page.getByLabel(/Element shape/)).toHaveCount(3);
  await page.getByRole("button", { name: "Place text" }).click();
  await page.getByRole("button", { name: "Place image" }).click();
  await expect(page.getByLabel(/Element image/)).toHaveCount(1);
  await page.getByRole("button", { name: "Place frame" }).click();
  await page.getByRole("button", { name: "Place swimlane" }).click();
  await expect(page.getByLabel(/Element frame/)).toHaveCount(2);
  await page.getByRole("button", { name: "Place table" }).click();
  await expect(page.getByLabel(/Element text/)).toHaveCount(2);

  // Requirement product card with placement snapshot.
  await page.getByRole("button", { name: "Place requirement card" }).click();
  const card = page.getByLabel(/Element product-card/).first();
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("PROPOSED")).toBeVisible();
  await expect(page.getByText(/Priority HIGH/)).toBeVisible();

  // Close the palette and nudge the (auto-selected) card fully into
  // the stage, then click it to open its inspector fields.
  await page.getByRole("button", { name: "Elements palette" }).click();
  await card.focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press("Shift+ArrowLeft");
  for (let i = 0; i < 5; i++) await page.keyboard.press("Shift+ArrowUp");
  await page.waitForTimeout(300);
  await card.click();
  await page.getByLabel("Card status").fill("APPROVED");
  await expect(page.getByText("APPROVED").first()).toBeVisible({ timeout: 10_000 });

  // Drag a palette ellipse into the canvas (HTML5 drop).
  await page.getByRole("button", { name: "Elements palette" }).click();
  await page.evaluate(() => {
    const button = document.querySelector('[aria-label="Place ellipse"]');
    const stage = document.querySelector('[aria-label="Freeform canvas"]');
    if (!button || !stage) throw new Error("palette/stage missing");
    const dt = new DataTransfer();
    button.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
    const rect = stage.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    stage.dispatchEvent(
      new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }),
    );
    stage.dispatchEvent(
      new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer: dt,
        clientX: cx,
        clientY: cy,
      }),
    );
  });
  await expect(page.getByLabel(/Element shape/)).toHaveCount(4, { timeout: 10_000 });

  // Autosave converges, reload persists everything.
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /Saved revision/ })
      .first(),
  ).toBeVisible({ timeout: 20_000 });
  await page.reload();
  const studio = page.getByLabel("Canvas studio");
  if (!(await studio.isVisible().catch(() => false))) {
    await page
      .getByRole("button", { name: /^Elements Board/ })
      .first()
      .click();
  }
  await expect(page.getByLabel(/Element product-card/)).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByText("APPROVED").first()).toBeVisible();
  await expect(page.locator('path[stroke-dasharray="7 5"]')).toHaveCount(1);
  await expect(page.getByLabel(/Element shape/)).toHaveCount(4);
  await expect(page.getByLabel(/Element frame/)).toHaveCount(2);
  await expect(page.getByLabel(/Element image/)).toHaveCount(1);
});

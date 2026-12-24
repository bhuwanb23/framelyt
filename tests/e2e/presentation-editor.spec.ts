import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.4: slide editor foundation — seeded deck/slide via API,
 * then exercised through the studio UI: inline text edit, drag-move
 * persisted at pointer-up, add/delete elements, stale-version notice.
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

const API = "http://localhost:4000/api/v1";

type Json = Record<string, unknown>;

async function readJson(res: {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
}): Promise<Json> {
  const body = (await res.json()) as Json;
  expect(res.ok(), JSON.stringify(body)).toBeTruthy();
  return body;
}

test("slide editor: text edit, drag, add/delete elements, stale notice", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-edit-${stamp}@example.com`;
  const wsName = `PresEdit WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Editor User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Editor Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Editor Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Editor deck" },
    }),
  );
  const slide = await readJson(
    await request.post(`${API}/presentations/${deck.id}/slides`, {
      headers,
      data: {
        expectedVersion: deck.version,
        elements: [
          {
            id: "t-1",
            kind: "TEXT",
            text: "Placeholder title",
            x: 100,
            y: 100,
            width: 600,
            height: 90,
          },
          {
            id: "s-1",
            kind: "SHAPE",
            shape: "RECT",
            fill: "#111111",
            x: 100,
            y: 260,
            width: 220,
            height: 120,
          },
        ],
      },
    }),
  );
  const slideId = slide.id as string;

  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const stage = page.getByLabel("Slide editor");
  await expect(stage.locator('[data-element-id="t-1"]')).toContainText("Placeholder title");

  // Inline text edit via inspector.
  await stage.locator('[data-element-id="t-1"]').click();
  await fillSettled(page.getByLabel("Element text"), "Launch Narrative 2026");
  await page.getByRole("button", { name: "Save text", exact: true }).click();
  await expect(stage.locator('[data-element-id="t-1"]')).toContainText("Launch Narrative 2026", {
    timeout: 15_000,
  });

  // Drag the text element right; persisted position must move.
  const box = await stage.locator('[data-element-id="t-1"]').boundingBox();
  expect(box).not.toBeNull();
  const cx = (box?.x ?? 0) + 30;
  const cy = (box?.y ?? 0) + 20;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy, { steps: 8 });
  await page.mouse.up();

  await page.waitForTimeout(1500);
  const afterDrag = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
  const moved = (afterDrag.elements as Array<{ id: string; x: number }>).find(
    (el) => el.id === "t-1",
  );
  expect(moved?.x ?? 0).toBeGreaterThanOrEqual(120);

  // Add a shape element, then delete it via the inspector.
  await stage.getByRole("button", { name: "Add shape element", exact: true }).click();
  await page.waitForTimeout(1500);
  const afterAdd = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
  expect((afterAdd.elements as unknown[]).length).toBe(3);

  await page.getByRole("button", { name: /SHAPE/ }).first().click();
  await page.getByRole("button", { name: "Delete element", exact: true }).click();
  await page.waitForTimeout(1500);
  const afterDelete = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
  expect((afterDelete.elements as unknown[]).length).toBe(2);

  // Stale version: bump the slide server-side, then save from the UI.
  const fresh = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
  await readJson(
    await request.patch(`${API}/slides/${slideId}`, {
      headers,
      data: { speakerNotes: "external edit", expectedVersion: fresh.version },
    }),
  );
  await stage.locator('[data-element-id="t-1"]').click();
  await fillSettled(page.getByLabel("Element text"), "Stale overwrite attempt");
  await page.getByRole("button", { name: "Save text", exact: true }).click();
  await expect(page.getByText(/changed elsewhere/)).toBeVisible({ timeout: 15_000 });
});

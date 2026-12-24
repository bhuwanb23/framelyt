import { expect, test } from "@playwright/test";

/**
 * Stage 3.13.4: slide editor foundation — seeded deck/slide via API,
 * then exercised through the studio UI: inline text edit, drag-move
 * persisted at pointer-up, add/delete elements, stale-version notice.
 */

const BASE = "http://127.0.0.1:4000";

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
  const suffix = Math.random().toString(36).slice(2, 8);
  const email = `pres-edit-${suffix}@example.com`;
  const password = "password123";

  const signedUp = await readJson(
    await request.post(`${BASE}/auth/signup`, { data: { email, password, name: "Editor" } }),
  );
  const token = signedUp.token as string;
  const headers = { Authorization: `Bearer ${token}` };

  const project = await readJson(
    await request.post(`${BASE}/projects`, { headers, data: { name: `Editor project ${suffix}` } }),
  );
  const projectId = project.id as string;

  const deck = await readJson(
    await request.post(`${BASE}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Editor deck" },
    }),
  );
  const slide = await readJson(
    await request.post(`${BASE}/presentations/${deck.id}/slides`, {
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

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page).toHaveURL(/\/workspace$/, { timeout: 20000 });
  await page.getByRole("link", { name: /Editor project/ }).click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20000 });

  const stage = page.getByLabel("Slide editor");
  await expect(stage.locator('[data-element-id="t-1"]')).toContainText("Placeholder title");

  // Inline text edit via inspector.
  await stage.locator('[data-element-id="t-1"]').click();
  await page.getByLabel("Element text").fill("Launch Narrative 2026");
  await page.getByRole("button", { name: "Save text", exact: true }).click();
  await expect(stage.locator('[data-element-id="t-1"]')).toContainText("Launch Narrative 2026", {
    timeout: 15000,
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
  const afterDrag = await readJson(await request.get(`${BASE}/slides/${slideId}`, { headers }));
  const moved = (afterDrag.elements as Array<{ id: string; x: number }>).find(
    (el) => el.id === "t-1",
  );
  expect(moved?.x ?? 0).toBeGreaterThanOrEqual(120);

  // Add a shape element, then delete it via the inspector.
  await stage.getByRole("button", { name: "Add shape element", exact: true }).click();
  await page.waitForTimeout(1500);
  const afterAdd = await readJson(await request.get(`${BASE}/slides/${slideId}`, { headers }));
  expect((afterAdd.elements as unknown[]).length).toBe(3);

  await page.getByRole("button", { name: /SHAPE/ }).first().click();
  await page.getByRole("button", { name: "Delete element", exact: true }).click();
  await page.waitForTimeout(1500);
  const afterDelete = await readJson(await request.get(`${BASE}/slides/${slideId}`, { headers }));
  expect((afterDelete.elements as unknown[]).length).toBe(2);

  // Stale version: bump the slide server-side, then save from the UI.
  const fresh = await readJson(await request.get(`${BASE}/slides/${slideId}`, { headers }));
  await readJson(
    await request.patch(`${BASE}/slides/${slideId}`, {
      headers,
      data: { speakerNotes: "external edit", expectedVersion: fresh.version },
    }),
  );
  await stage.locator('[data-element-id="t-1"]').click();
  await page.getByLabel("Element text").fill("Stale overwrite attempt");
  await page.getByRole("button", { name: "Save text", exact: true }).click();
  await expect(page.getByText(/changed elsewhere/)).toBeVisible({ timeout: 15000 });
});

import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.5: layout engine — seeded freeform slide, apply
 * TWO_COLUMN from the studio picker, verify slot placement,
 * placeholders, region guides, and API persistence.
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

test("slide layouts: apply, guides, placeholders, persistence", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-layout-${stamp}@example.com`;
  const wsName = `PresLayout WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Layout User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Layout Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Layout Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Layout deck" },
    }),
  );
  const slide = await readJson(
    await request.post(`${API}/presentations/${deck.id}/slides`, {
      headers,
      data: {
        expectedVersion: deck.version,
        elements: [
          {
            id: "t-body",
            kind: "TEXT",
            text: "Some body copy",
            x: 40,
            y: 40,
            width: 300,
            height: 80,
          },
          {
            id: "t-title",
            kind: "TEXT",
            text: "Quarterly Title",
            fontSize: 44,
            x: 700,
            y: 550,
            width: 480,
            height: 100,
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
  await page.getByLabel("Slide layout").selectOption("TWO_COLUMN");

  // Region guides render for the applied layout.
  await expect(stage.locator('[data-testid="layout-guide"]')).toHaveCount(3, { timeout: 15_000 });
  await expect(stage.locator('[data-slot-id="right"]')).toBeVisible();

  await page.waitForTimeout(1200);
  const after = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
  expect(after.layoutId).toBe("TWO_COLUMN");
  const elements = after.elements as Array<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  const byId = new Map(elements.map((e) => [e.id, e]));
  const title = byId.get("t-title");
  expect(title?.y).toBeLessThan(160);
  expect(title?.x).toBeGreaterThanOrEqual(64);
  const body = byId.get("t-body");
  expect(body?.x).toBeLessThan(624);
  expect(body?.y).toBeGreaterThanOrEqual(190);
  expect(byId.has("layout-two_column-right")).toBeTruthy();
  for (const el of elements) {
    expect(el.x + el.width).toBeLessThanOrEqual(1280);
    expect(el.y + el.height).toBeLessThanOrEqual(720);
  }

  // Switching layouts re-slots deterministically.
  await page.getByLabel("Slide layout").selectOption("AGENDA");
  await expect(stage.locator('[data-testid="layout-guide"]')).toHaveCount(2, { timeout: 15_000 });
  await page.waitForTimeout(1200);
  const agenda = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
  expect(agenda.layoutId).toBe("AGENDA");
});

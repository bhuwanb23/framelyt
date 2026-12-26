import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.7: templates — create a deck from the PITCH template
 * in the studio gallery, verify instantiated slides/theme via API,
 * and reject unknown template ids.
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

test("presentation templates: from-template creates instantiated deck", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-tpl-${stamp}@example.com`;
  const wsName = `PresTpl WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Template User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Template Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Template Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  // Unknown template ids are rejected by schema validation.
  const bad = await request.post(`${API}/projects/${projectId}/presentations/from-template`, {
    headers,
    data: { templateId: "NOPE", title: "Nope deck" },
  });
  expect(bad.status()).toBe(400);

  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  await fillSettled(page.getByLabel("New presentation title"), "Series A Pitch");
  await page.getByLabel("Presentation template").selectOption("PITCH");
  await page.getByRole("button", { name: "Create from template", exact: true }).click();

  const stage = page.getByLabel("Slide editor");
  await expect(stage).toContainText("Investor Pitch", { timeout: 20_000 });

  // Six instantiated slides in the navigator.
  await expect(page.getByRole("button", { name: "Slide 6", exact: true })).toBeVisible({
    timeout: 15_000,
  });

  const deckRes = await readJson(
    await request.get(`${API}/projects/${projectId}/presentations`, { headers }),
  );
  const decks = deckRes as unknown as Array<Record<string, unknown>>;
  const deck = decks.find((d) => d.title === "Series A Pitch");
  expect(deck).toBeTruthy();
  expect(deck?.themeId).toBe("EXECUTIVE");
  expect((deck?.slideIds as string[]).length).toBe(6);

  const firstSlideId = (deck?.slideIds as string[])[0];
  const first = await readJson(await request.get(`${API}/slides/${firstSlideId}`, { headers }));
  expect(first.layoutId).toBe("TITLE");

  // Jump to the metrics slide in the UI; guides show 5 regions.
  await page.getByRole("button", { name: "Slide 4", exact: true }).click();
  await expect(page.getByLabel("Slide editor").locator('[data-testid="layout-guide"]')).toHaveCount(
    5,
    { timeout: 15_000 },
  );
});

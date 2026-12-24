import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.6: theme system — switch deck theme from the studio
 * inspector, verify renderer token application (data-theme-id +
 * computed background) and API persistence.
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

test("presentation themes: switch applies tokens and persists", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-theme-${stamp}@example.com`;
  const wsName = `PresTheme WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Theme User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Theme Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Theme Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Theme deck" },
    }),
  );
  await readJson(
    await request.post(`${API}/presentations/${deck.id}/slides`, {
      headers,
      data: {
        expectedVersion: deck.version,
        elements: [
          {
            id: "t-1",
            kind: "TEXT",
            text: "Themed headline",
            x: 100,
            y: 100,
            width: 600,
            height: 90,
          },
        ],
      },
    }),
  );

  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const stageRenderer = page.getByLabel("Slide editor").locator('[data-testid="slide-renderer"]');
  await expect(stageRenderer).toHaveAttribute("data-theme-id", "DEFAULT");

  await page.getByLabel("Presentation theme").selectOption("DARK");
  await expect(stageRenderer).toHaveAttribute("data-theme-id", "DARK", { timeout: 15_000 });
  const bg = await stageRenderer.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe("rgb(15, 23, 42)");

  await page.waitForTimeout(1000);
  const after = await readJson(await request.get(`${API}/presentations/${deck.id}`, { headers }));
  expect(after.themeId).toBe("DARK");

  // Brand overrides merge over the base theme (API-level).
  const fresh = await readJson(await request.get(`${API}/presentations/${deck.id}`, { headers }));
  await readJson(
    await request.patch(`${API}/presentations/${deck.id}`, {
      headers,
      data: {
        themeOverrides: { background: "#101010" },
        expectedVersion: fresh.version,
      },
    }),
  );
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });
  const reloaded = page.getByLabel("Slide editor").locator('[data-testid="slide-renderer"]');
  await expect(reloaded).toHaveAttribute("data-theme-id", "DARK", { timeout: 15_000 });
  const bg2 = await reloaded.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg2).toBe("rgb(16, 16, 16)");
});

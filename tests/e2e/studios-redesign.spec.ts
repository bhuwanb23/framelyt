import { expect, test, type Page } from "@playwright/test";

// Studios convergence wave: Research header/compare, Ideation funnel with
// real stage state, Canvas toolbar/palette/zoom chrome.

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupIde(page: Page): Promise<void> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Studio Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`studio-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Studio WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Studio Project ${tag}`, slug: `studio-${tag}` },
    })
  ).json()) as { id: string };
  await page.goto(`${WEB}/workspace/${ws.id}/projects/${proj.id}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
}

test("research studio: header card, navigator, compare opens", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: /^research$/i })
    .click();
  await expect(page.getByRole("heading", { name: /research studio/i })).toBeVisible();
  await expect(page.getByLabel(/research navigator/i)).toBeVisible();
  await expect(page.getByLabel(/research workbench/i)).toBeVisible();
  await page
    .getByRole("button", { name: /compare investigations/i })
    .first()
    .click();
  const compare = page.getByLabel(/compare investigations/i).last();
  await expect(compare).toBeVisible();
  await expect(compare.getByLabel(/compare session a/i)).toBeVisible();
});

test("ideation studio: funnel stages reflect real state", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: /^ideation$/i })
    .click();
  const funnel = page.getByLabel(/ideation funnel/i);
  await expect(funnel).toBeVisible({ timeout: 20_000 });
  await expect(funnel.locator('[aria-current="step"]')).toContainText(/capture/i);

  await page.getByLabel(/idea title/i).fill("Adaptive backpressure");
  await page.getByLabel(/raw description/i).fill("Shed retries before editor saves.");
  await page.getByRole("button", { name: /capture idea/i }).click();

  // After capture the funnel advances to Clarify with a real Capture count.
  await expect(funnel.locator('[aria-current="step"]')).toContainText(/clarify/i, {
    timeout: 20_000,
  });
  await expect(funnel).toContainText(/capture · 1/i);
});

test("canvas studio: toolbar tools, elements palette, zoom readout", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  await page.getByRole("button", { name: "New diagram" }).click();
  await page.getByLabel("New canvas title").fill("Studio Flow");
  await page.getByRole("button", { name: "Create canvas" }).click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });

  // Toolbar: view toggle + palette toggle keep their aria contracts.
  await expect(page.getByRole("button", { name: /structured view/i })).toBeVisible();
  await page.getByRole("button", { name: /elements palette/i }).click();
  await expect(page.getByLabel(/basic elements/i)).toBeVisible();

  // Zoom controls: readout starts at a percentage and changes on Zoom in.
  const level = page.getByLabel(/zoom level/i);
  await expect(level).toBeVisible();
  await expect(level).toContainText(/%/);
  const before = (await level.textContent())?.trim();
  await page.getByRole("button", { name: /zoom in/i }).click();
  await expect.poll(async () => (await level.textContent())?.trim()).not.toBe(before);
});

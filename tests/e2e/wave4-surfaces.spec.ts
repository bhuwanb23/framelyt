import { expect, test, type Page } from "@playwright/test";

// Wave 4 visual replacement: Impact Graph, AI Assistant dock,
// Global Search, and Command Palette — flows preserved end-to-end.

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupIde(
  page: Page,
): Promise<{ projectId: string; headers: Record<string, string> }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Wave4 Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`wave4-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Wave4 WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Wave4 Project ${tag}`, slug: `wave4-${tag}` },
    })
  ).json()) as { id: string };
  await page.goto(`${WEB}/workspace/${ws.id}/projects/${proj.id}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  return { projectId: proj.id, headers };
}

function featureNav(page: Page) {
  return page.getByRole("navigation", { name: /feature navigation/i });
}

test("graph: modes tab switch, node search selects into inspector", async ({ page, request }) => {
  test.setTimeout(180_000);
  const { projectId, headers } = await setupIde(page);
  const tag = uniq();
  const title = `Wave4 graph node ${tag}`;
  const res = await request.post(`${API}/projects/${projectId}/entities`, {
    headers,
    data: { type: "REQUIREMENT", title, payload: { statement: "Wave4 graph probe" } },
  });
  expect(res.ok()).toBeTruthy();

  await featureNav(page)
    .getByRole("button", { name: /^graph$/i })
    .click();
  await expect(page.locator('[data-testid="graph-explorer"]')).toBeVisible({ timeout: 20_000 });

  await page.locator('[data-testid="graph-mode-trace"]').click();
  await expect(page.locator('[data-testid="graph-mode-trace"]')).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.locator('[data-testid="graph-mode-explore"]').click();

  await page.locator('[data-testid="graph-filter-search"]').fill(title);
  const node = page.locator('[data-testid="graph-explorer"]').getByText(title).first();
  await expect(node).toBeVisible({ timeout: 20_000 });
  await node.click();
  await expect(page.locator('[data-testid="graph-inspector"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-testid="graph-inspector-title"]')).toContainText(title);
});

test("assistant: mode switch and chat message renders", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);

  const modeGroup = page.getByRole("group", { name: /chat mode/i });
  await expect(modeGroup).toBeVisible({ timeout: 20_000 });
  await modeGroup.getByRole("button", { name: /^plan$/i }).click();
  await expect(modeGroup.getByRole("button", { name: /^plan$/i })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await modeGroup.getByRole("button", { name: /^ask$/i }).click();
  await expect(modeGroup.getByRole("button", { name: /^ask$/i })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  const tag = uniq();
  await page.getByLabel(/chat input/i).fill(`Wave4 hello ${tag}`);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel(/chat messages/i).getByText(`Wave4 hello ${tag}`)).toBeVisible({
    timeout: 20_000,
  });
});

test("global search: shortcut opens, query finds seeded entity, Enter opens it", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const { projectId, headers } = await setupIde(page);
  const tag = uniq();
  const title = `Wave4 searchable ${tag}`;
  const res = await request.post(`${API}/projects/${projectId}/entities`, {
    headers,
    data: { type: "REQUIREMENT", title, payload: { statement: "Wave4 search probe" } },
  });
  expect(res.ok()).toBeTruthy();

  await page.keyboard.press("Control+Shift+f");
  const dialog = page.getByRole("dialog", { name: /global search/i });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await page.locator("#global-search-input").fill(title);
  await expect(dialog.getByText(title).first()).toBeVisible({ timeout: 20_000 });
  // Wait until the active hit (and its preview) settles before pressing Enter.
  await expect(dialog.getByLabel(/result preview/i)).toContainText(title, { timeout: 20_000 });
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("tab", { name: new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }),
  ).toBeVisible({
    timeout: 20_000,
  });
});

test("command palette: shortcut opens, filter narrows, Enter runs", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);

  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: /command palette/i });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await page.locator("#command-palette-input").fill("toggle sidebar");
  await expect(dialog.getByRole("option", { name: /toggle sidebar/i }).first()).toBeVisible({
    timeout: 20_000,
  });
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
});

import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9 Wave A (3.9.1–3.9.3) — Roadmap Studio shell: create roadmap,
 * add initiative/feature hierarchy, edit item (status + priority),
 * optimistic-concurrency 409, hierarchy cycle 400, API spot-checks.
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

test("roadmap workspace: create roadmap, hierarchy, edit, 409/400 guards", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-a-${stamp}@example.com`;
  const wsName = `RmA WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap A User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Clinic Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Clinic Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 15_000 });

  // Create roadmap (UI).
  await fillSettled(explorer.getByLabel(/new roadmap title/i), "Clinic Roadmap Q3");
  await explorer.getByRole("button", { name: /create roadmap/i }).click({ timeout: 20_000 });
  await expect(page.getByText(/Created roadmap Clinic Roadmap Q3 \(version 1\)/)).toBeVisible({
    timeout: 15_000,
  });

  const listRes = await request.get(`${API}/projects/${projectId}/roadmaps`, { headers });
  expect(listRes.status()).toBe(200);
  const roadmaps = (await listRes.json()) as Array<{ id: string; title: string }>;
  const roadmap = roadmaps.find((r) => r.title === "Clinic Roadmap Q3");
  expect(roadmap).toBeTruthy();

  const itemsRegion = page.getByLabel("Roadmap items", { exact: true });

  // Add initiative (UI).
  await fillSettled(itemsRegion.getByLabel(/new item title/i), "Booking initiative");
  await itemsRegion.getByLabel(/new item type/i).selectOption("INITIATIVE", { timeout: 10_000 });
  await itemsRegion.getByRole("button", { name: /add item/i }).click({ timeout: 20_000 });
  await expect(page.getByText(/Added INITIATIVE "Booking initiative" \(version 1\)/)).toBeVisible({
    timeout: 15_000,
  });

  const itemsRes1 = await request.get(`${API}/roadmaps/${roadmap!.id}/items`, { headers });
  expect(itemsRes1.status()).toBe(200);
  const items1 = (await itemsRes1.json()) as Array<{ id: string; title: string }>;
  const initiative = items1.find((i) => i.title === "Booking initiative");
  expect(initiative).toBeTruthy();

  // Add feature child under the initiative (UI parent select).
  await fillSettled(itemsRegion.getByLabel(/new item title/i), "Online booking");
  await itemsRegion.getByLabel(/new item type/i).selectOption("FEATURE", { timeout: 10_000 });
  await itemsRegion
    .getByLabel(/new item parent/i)
    .selectOption(initiative!.id, { timeout: 10_000 });
  await itemsRegion.getByRole("button", { name: /add item/i }).click({ timeout: 20_000 });
  await expect(page.getByText(/Added FEATURE "Online booking" \(version 1\)/)).toBeVisible({
    timeout: 15_000,
  });

  // Edit the feature in the item editor (UI): status + priority, version 1 -> 2.
  const editor = page.getByLabel("Roadmap item editor", { exact: true });
  await itemsRegion.getByRole("button", { name: /Online booking/ }).click({ timeout: 20_000 });
  await expect(editor.getByLabel(/item title/i)).toHaveValue("Online booking", { timeout: 10_000 });
  await editor.getByLabel(/item status/i).selectOption("PLANNED", { timeout: 10_000 });
  await fillSettled(editor.getByLabel(/item priority/i), "42");
  await editor.getByRole("button", { name: /save item/i }).click({ timeout: 20_000 });
  await expect(page.getByText(/Saved "Online booking" \(version 2\)/)).toBeVisible({
    timeout: 15_000,
  });

  // API checks: hierarchy nesting, parent link, stale-version 409, cycle 400.
  const hierRes = await request.get(`${API}/roadmaps/${roadmap!.id}/hierarchy`, { headers });
  expect(hierRes.status()).toBe(200);
  const hierarchy = (await hierRes.json()) as Array<{
    item: { title: string; id: string };
    children: Array<{ item: { title: string } }>;
  }>;
  const root = hierarchy.find((n) => n.item.title === "Booking initiative");
  expect(root?.children.some((c) => c.item.title === "Online booking")).toBe(true);

  const itemsRes2 = await request.get(`${API}/roadmaps/${roadmap!.id}/items`, { headers });
  const items2 = (await itemsRes2.json()) as Array<{
    id: string;
    title: string;
    parentId: string | null;
    planningStatus: string;
    priority: number | null;
    version: number;
  }>;
  const feature = items2.find((i) => i.title === "Online booking");
  expect(feature?.parentId).toBe(initiative!.id);
  expect(feature?.planningStatus).toBe("PLANNED");
  expect(feature?.priority).toBe(42);

  const staleRes = await request.patch(`${API}/roadmap-items/${feature!.id}`, {
    headers,
    data: { planningStatus: "BLOCKED", expectedVersion: 1 },
  });
  expect(staleRes.status()).toBe(409);

  const cycleRes = await request.patch(`${API}/roadmap-items/${initiative!.id}`, {
    headers,
    data: { parentId: feature!.id, expectedVersion: 1 },
  });
  expect(cycleRes.status()).toBe(400);
});

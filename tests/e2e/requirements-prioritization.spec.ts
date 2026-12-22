import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave D (3.8.13) — scope & prioritization: RICE inputs compute a
 * server-side score, an in-scope requirement depending on an out-of-scope
 * one raises an ERROR scope warning, bulk-prioritize clears it, and the
 * navigator scope filter acts as the MVP board (fake provider).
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

async function fillTyped(locator: ReturnType<Page["getByLabel"]>, value: string): Promise<void> {
  await locator.click({ timeout: 20_000 });
  await locator.press("Control+A");
  await locator.pressSequentially(value, { timeout: 20_000 });
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
}

const API = "http://localhost:4000/api/v1";

test("requirements prioritization: RICE score, scope warning, bulk, MVP filter", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `req-d-${stamp}@example.com`;
  const wsName = `ReqD WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Req D User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Prioritization Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Prioritization Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Requirements", exact: true })
    .click({ timeout: 20_000 });
  const workspace = page.getByLabel(/requirements workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/requirements navigator/i);
  const workbench = workspace.getByLabel(/requirements workbench/i);
  const list = navigator.getByLabel(/requirement list/i);
  const editor = workbench.getByLabel("Requirement detail", { exact: true });

  async function createViaNavigator(
    title: string,
    description: string,
    expectedKey: string,
  ): Promise<void> {
    await fillTyped(navigator.getByLabel(/requirement title/i), title);
    await fillTyped(navigator.getByLabel(/requirement description/i), description);
    const posted = page.waitForResponse(
      (r) => r.request().method() === "POST" && /\/requirements$/.test(r.url()),
      { timeout: 30_000 },
    );
    await navigator.getByRole("button", { name: /create requirement/i }).click({ timeout: 20_000 });
    const res = await posted;
    expect(res.status()).toBe(201);
    const created = (await res.json()) as { key: string };
    expect(created.key).toBe(expectedKey);
    await expect(list).toContainText(title, { timeout: 15_000 });
    // The search box still holds this title and would hide later creates;
    // clearing it refetches the full list (REQ-001 is always present).
    await navigator.getByLabel(/search requirements/i).fill("");
    await expect(list).toContainText("REQ-001", { timeout: 15_000 });
  }

  await createViaNavigator(
    "Patient can book appointments",
    "Patients book a slot and see a confirmation.",
    "REQ-001",
  );
  await createViaNavigator(
    "Walk-in bookings without account",
    "Guests book without registering an account.",
    "REQ-002",
  );

  // REQ-001 into MVP scope via the editor.
  await list
    .getByRole("button", { name: /Patient can book appointments/ })
    .click({ timeout: 20_000 });
  await editor.getByLabel("Scope", { exact: true }).selectOption("IN_SCOPE");
  await editor.getByRole("button", { name: /save requirement/i }).click({ timeout: 20_000 });
  // Wait for the save to land (version bump) before touching the
  // prioritization panel — its resync would wipe in-progress input.
  await expect(editor).toContainText("version 2", { timeout: 15_000 });

  // RICE inputs on REQ-001: 1000 * 3 * 0.8 / 2 = 1200 (server-computed).
  const prio = workbench.getByLabel("Prioritization", { exact: true });
  await prio.getByLabel(/prioritization method/i).selectOption("RICE");
  await fillTyped(prio.getByLabel(/reach/i), "1000");
  await fillTyped(prio.getByLabel(/impact/i), "3");
  await fillTyped(prio.getByLabel(/confidence/i), "0.8");
  await fillTyped(prio.getByLabel(/effort/i), "2");
  await prio.getByRole("button", { name: /save prioritization/i }).click({ timeout: 20_000 });
  await expect(prio).toContainText("Score: 1200", { timeout: 15_000 });

  // REQ-002 out of scope via the editor.
  await list
    .getByRole("button", { name: /Walk-in bookings without account/ })
    .click({ timeout: 20_000 });
  await editor.getByLabel("Scope", { exact: true }).selectOption("OUT_OF_SCOPE");
  await editor.getByRole("button", { name: /save requirement/i }).click({ timeout: 20_000 });

  // REQ-001 DEPENDS_ON REQ-002 → scope warning fires.
  await list
    .getByRole("button", { name: /Patient can book appointments/ })
    .click({ timeout: 20_000 });
  const depsPanel = workbench.getByLabel(/requirement dependencies/i);
  await depsPanel
    .getByLabel(/depends on requirement/i)
    .selectOption({ label: "REQ-002 Walk-in bookings without account" });
  await depsPanel.getByLabel(/dependency type/i).selectOption("DEPENDS_ON");
  await depsPanel.getByRole("button", { name: /add dependency/i }).click({ timeout: 20_000 });
  await expect(depsPanel).toContainText("DEPENDS_ON → REQ-002", { timeout: 15_000 });

  const warnPanel = workbench.getByLabel(/scope warnings/i);
  // Dependency adds don't bump requirement versions, so refresh explicitly.
  await warnPanel
    .getByRole("button", { name: /refresh scope warnings/i })
    .click({ timeout: 20_000 });
  await expect(warnPanel).toContainText("ERROR", { timeout: 15_000 });
  await expect(warnPanel).toContainText("REQ-001", { timeout: 15_000 });
  // Bulk-prioritize REQ-002 into scope; warning clears on refresh.
  const listRes = await request.get(`${API}/projects/${projectId}/requirements`, { headers });
  const rows = (await listRes.json()) as Array<{ id: string; key: string }>;
  const reqA = rows.find((r) => r.key === "REQ-001")!.id;
  const reqB = rows.find((r) => r.key === "REQ-002")!.id;
  const bulkRes = await request.post(`${API}/projects/${projectId}/requirements/bulk-prioritize`, {
    headers,
    data: { items: [{ id: reqB, scope: "IN_SCOPE" }] },
  });
  expect(bulkRes.status()).toBe(201);
  const bulkBody = (await bulkRes.json()) as { updated: unknown[]; skipped: unknown[] };
  expect(bulkBody.updated).toHaveLength(1);
  expect(bulkBody.skipped).toHaveLength(0);
  await warnPanel
    .getByRole("button", { name: /refresh scope warnings/i })
    .click({ timeout: 20_000 });
  await expect(warnPanel).toContainText("No dependency scope conflicts.", { timeout: 15_000 });
  // Navigator scope filter = MVP board (both in scope now).
  await navigator.getByLabel(/scope filter/i).selectOption("IN_SCOPE", { timeout: 20_000 });
  await expect(list).toContainText("REQ-001", { timeout: 15_000 });
  await expect(list).toContainText("REQ-002", { timeout: 15_000 });

  // API: score + scope persisted on REQ-001.
  const aRes = await request.get(`${API}/requirements/${reqA}`, { headers });
  const aBody = (await aRes.json()) as {
    scope: string;
    prioritization?: { method: string; score?: number };
  };
  expect(aBody.scope).toBe("IN_SCOPE");
  expect(aBody.prioritization?.method).toBe("RICE");
  expect(aBody.prioritization?.score).toBe(1200);
});

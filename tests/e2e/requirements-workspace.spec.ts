import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave A (3.8.1–3.8.3) — Requirements Studio shell with the fake
 * provider (no AI surfaces yet): capture a requirement (REQ-001 key),
 * detail edit + lifecycle move, parent linking, search, API spot-checks.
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

test("requirements workspace: create, REQ key, lifecycle, parent, search", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `req-a-${stamp}@example.com`;
  const wsName = `ReqA WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Req A User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Booking Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Booking Project").first()).toBeVisible({ timeout: 15_000 });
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
  await expect(list).toContainText("No requirements yet", { timeout: 15_000 });

  // ---- Create REQ-001 ----
  await fillSettled(navigator.getByLabel(/requirement title/i), "Patient can book appointments");
  await fillSettled(
    navigator.getByLabel(/requirement description/i),
    "The system lets patients book an available slot and shows a confirmation.",
  );
  await navigator.getByLabel(/requirement type/i).selectOption("FUNCTIONAL");
  await navigator.getByLabel(/requirement priority/i).selectOption("MUST");
  await navigator.getByRole("button", { name: /create requirement/i }).click({ timeout: 20_000 });
  await expect(list).toContainText("REQ-001", { timeout: 15_000 });
  await expect(list).toContainText("Patient can book appointments");

  const detail = workbench.getByLabel(/requirement detail/i);
  await expect(detail).toContainText("REQ-001");

  // ---- Lifecycle DRAFT -> SUBMITTED (version-checked save) ----
  await detail.getByLabel(/lifecycle/i).selectOption("SUBMITTED");
  await detail.getByRole("button", { name: /save requirement/i }).click({ timeout: 20_000 });
  await expect(detail).toContainText(/SUBMITTED/, { timeout: 15_000 });
  await expect(detail).toContainText(/version 2/);

  // ---- Create REQ-002 and parent it under REQ-001 ----
  await fillSettled(navigator.getByLabel(/requirement title/i), "Patient pays online");
  await fillSettled(
    navigator.getByLabel(/requirement description/i),
    "Patients can pay the consultation fee online after booking.",
  );
  await navigator.getByRole("button", { name: /create requirement/i }).click({ timeout: 20_000 });
  await expect(list).toContainText("REQ-002", { timeout: 15_000 });

  await detail.getByLabel(/parent requirement/i).selectOption({
    label: "REQ-001 Patient can book appointments",
  });
  await detail.getByRole("button", { name: /save requirement/i }).click({ timeout: 20_000 });
  await expect(detail).toContainText(/version 2/, { timeout: 15_000 });

  // ---- Search narrows the list ----
  await fillSettled(navigator.getByLabel(/search requirements/i), "zzz-no-match");
  await expect(list).toContainText("No requirements yet", { timeout: 15_000 });
  await fillSettled(navigator.getByLabel(/search requirements/i), "book appointments");
  await expect(list).toContainText("REQ-001", { timeout: 15_000 });

  // ---- API spot-checks ----
  const listRes = await request.get(`${API}/projects/${projectId}/requirements`, { headers });
  expect(listRes.status()).toBe(200);
  const rows = (await listRes.json()) as Array<{
    id: string;
    key: string;
    lifecycle: string;
    parentId: string | null;
    version: number;
    reqType: string;
  }>;
  expect(rows.length).toBe(2);
  const req1 = rows.find((r) => r.key === "REQ-001");
  const req2 = rows.find((r) => r.key === "REQ-002");
  expect(req1?.lifecycle).toBe("SUBMITTED");
  expect(req1?.reqType).toBe("FUNCTIONAL");
  expect(req1?.version).toBeGreaterThanOrEqual(2);
  expect(req2?.parentId).toBe(req1?.id);

  // Anon 401
  const anon = await request.get(`${API}/projects/${projectId}/requirements`);
  expect(anon.status()).toBe(401);
});

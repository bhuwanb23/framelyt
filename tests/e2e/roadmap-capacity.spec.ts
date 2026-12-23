import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9 Wave E (3.9.11) — capacity plans + entries: UI create plan,
 * availability/allocation entries, workload rollup with per-item
 * allocation and over-allocation warning; API workload + bad-item 404.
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

test("roadmap capacity: plan, entries, workload over-allocation", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-e11-${stamp}@example.com`;
  const wsName = `RmE11 WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap E11 User");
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

  // Roadmap + one item for allocation references (via API).
  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers,
    data: { title: "Capacity Roadmap" },
  });
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;
  const itemRes = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
    headers,
    data: { roadmapId, title: "Booking", itemType: "FEATURE" },
  });
  expect(itemRes.status()).toBe(201);
  const bookingId = ((await itemRes.json()) as { id: string }).id;

  // UI: open Roadmaps, create plan + entries in the capacity panel.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const capacity = page.getByLabel("Capacity planning", { exact: true });
  await expect(capacity).toBeVisible({ timeout: 15_000 });

  await fillSettled(capacity.getByLabel(/capacity plan name/i), "Q1 Capacity");
  await capacity.getByRole("button", { name: /create capacity plan/i }).click({ timeout: 20_000 });
  await expect(capacity).toContainText(/Created capacity plan "Q1 Capacity"/, {
    timeout: 15_000,
  });

  // Availability 10 for user-1 in week of 2026-01-05.
  await fillSettled(capacity.getByLabel(/entry user/i), "user-1");
  await fillSettled(capacity.getByLabel(/entry period/i), "2026-01-05");
  await capacity.getByLabel(/entry kind/i).selectOption("AVAILABILITY", { timeout: 10_000 });
  await fillSettled(capacity.getByLabel(/entry value/i), "10");
  await capacity.getByRole("button", { name: /add capacity entry/i }).click({ timeout: 20_000 });
  await expect(capacity).toContainText(/Added AVAILABILITY entry for user-1/, {
    timeout: 15_000,
  });

  // Select the roadmap so its items populate the entry-item picker, then
  // allocate 12 to Booking for the same user+period (over-allocated).
  await page
    .getByLabel("Roadmap explorer", { exact: true })
    .getByRole("button", { name: "Capacity Roadmap", exact: true })
    .click({ timeout: 20_000 });
  await capacity.getByLabel(/entry kind/i).selectOption("ALLOCATION", { timeout: 10_000 });
  await fillSettled(capacity.getByLabel(/entry value/i), "12");
  await capacity.getByLabel(/entry item/i).selectOption({ label: "Booking" }, { timeout: 10_000 });
  await capacity.getByRole("button", { name: /add capacity entry/i }).click({ timeout: 20_000 });
  await expect(capacity).toContainText(/Added ALLOCATION entry for user-1/, {
    timeout: 15_000,
  });
  await expect(capacity).toContainText(/user-1 · 2026-01-05 · availability 10 · allocation 12/, {
    timeout: 15_000,
  });
  await expect(capacity).toContainText(/Booking: 12/);
  await expect(capacity).toContainText(/Over-allocated: user user-1/);

  // API: plan lookup, workload flags, holiday reporting, bad-item 404.
  const plansRes = await request.get(`${API}/projects/${projectId}/capacity-plans`, { headers });
  const plans = (await plansRes.json()) as Array<{ id: string; name: string; entryCount: number }>;
  const plan = plans.find((p) => p.name === "Q1 Capacity");
  expect(plan).toBeTruthy();
  expect(plan!.entryCount).toBe(2);

  const holidayRes = await request.post(`${API}/capacity-plans/${plan!.id}/entries`, {
    headers,
    data: {
      userId: "user-1",
      role: "engineer",
      periodStart: "2026-01-05",
      kind: "HOLIDAY",
      value: 1,
    },
  });
  expect(holidayRes.status()).toBe(201);

  const workloadRes = await request.get(`${API}/capacity-plans/${plan!.id}/workload`, { headers });
  expect(workloadRes.status()).toBe(200);
  const workload = (await workloadRes.json()) as {
    unit: string;
    rows: Array<{
      userId: string;
      availability: number;
      allocation: number;
      holiday: number;
      overAllocated: boolean;
      itemAllocations: Array<{ itemId: string; value: number }>;
    }>;
    warnings: string[];
  };
  expect(workload.unit).toBe("PERSON_DAYS");
  const row = workload.rows.find((r) => r.userId === "user-1");
  expect(row).toMatchObject({ availability: 10, allocation: 12, holiday: 1, overAllocated: true });
  expect(row!.itemAllocations).toEqual([{ itemId: bookingId, value: 12 }]);
  expect(workload.warnings.some((w) => w.includes("user-1"))).toBe(true);

  const badItem = await request.post(`${API}/capacity-plans/${plan!.id}/entries`, {
    headers,
    data: {
      userId: "user-1",
      periodStart: "2026-01-05",
      kind: "ALLOCATION",
      value: 1,
      itemId: "missing-item-id",
    },
  });
  expect(badItem.status()).toBe(404);
});

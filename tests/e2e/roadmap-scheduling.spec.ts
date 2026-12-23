import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9 Wave F (3.9.12) — deterministic CPM scheduling: working-day
 * forward pass over a dependency chain (weekend skip), slack, milestone
 * deadline conflicts, unestimated flagging, cycle conflict (no hang),
 * capacity-feasibility warnings, reproducibility, and the UI panel.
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

test("roadmap scheduling: CPM dates, slack, conflicts, capacity check, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-f-${stamp}@example.com`;
  const wsName = `RmF WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap F User");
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

  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers,
    data: { title: "Schedule Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  async function createItem(data: Record<string, unknown>): Promise<string> {
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers,
      data: { roadmapId, ...data },
    });
    expect(res.status(), `create ${String(data.title)}`).toBe(201);
    return ((await res.json()) as { id: string }).id;
  }
  async function depend(itemId: string, targetId: string): Promise<void> {
    const res = await request.post(`${API}/roadmap-items/${itemId}/dependencies`, {
      headers,
      data: { targetId, direction: "DEPENDS_ON" },
    });
    expect(res.status()).toBe(201);
  }

  const alphaId = await createItem({
    title: "Alpha",
    itemType: "FEATURE",
    estimateValue: 5,
    estimateUnit: "PERSON_DAYS",
  });
  const betaId = await createItem({
    title: "Beta",
    itemType: "FEATURE",
    estimateValue: 3,
    estimateUnit: "PERSON_DAYS",
  });
  const gammaId = await createItem({
    title: "Gamma",
    itemType: "FEATURE",
    estimateValue: 2,
    estimateUnit: "PERSON_DAYS",
  });
  const parallelId = await createItem({
    title: "Parallel",
    itemType: "FEATURE",
    estimateValue: 1,
    estimateUnit: "PERSON_DAYS",
  });
  const launchId = await createItem({
    title: "Launch",
    itemType: "MILESTONE",
    estimateValue: 1,
    estimateUnit: "PERSON_DAYS",
    targetDate: "2026-01-15T00:00:00.000Z",
  });
  const unestimatedId = await createItem({ title: "Unestimated", itemType: "FEATURE" });

  await depend(betaId, alphaId);
  await depend(gammaId, betaId);
  await depend(launchId, gammaId);
  await depend(unestimatedId, alphaId);

  const input = { startDate: "2026-01-05", hoursPerDay: 8, holidays: [] };
  const calcRes = await request.post(`${API}/roadmaps/${roadmapId}/schedule/calculate`, {
    headers,
    data: input,
  });
  expect(calcRes.status()).toBe(201);
  const schedule = (await calcRes.json()) as {
    finishDate: string | null;
    criticalPath: string[];
    unestimatedItemIds: string[];
    capacityWarnings: string[];
    items: Array<{
      itemId: string;
      title: string;
      scheduledStart: string;
      scheduledFinish: string;
      slackWorkingDays: number | null;
      unscheduledReason: string | null;
    }>;
    conflicts: Array<{ itemId: string; kind: string; message: string }>;
  };
  const byTitle = (title: string) => schedule.items.find((i) => i.title === title);

  // Chain arithmetic incl. weekend skip: Mon 01-05 +5wd = Fri 01-09, etc.
  expect(byTitle("Alpha")).toMatchObject({
    scheduledStart: "2026-01-05",
    scheduledFinish: "2026-01-09",
  });
  expect(byTitle("Beta")).toMatchObject({
    scheduledStart: "2026-01-12",
    scheduledFinish: "2026-01-14",
  });
  expect(byTitle("Gamma")).toMatchObject({
    scheduledStart: "2026-01-15",
    scheduledFinish: "2026-01-16",
  });
  expect(byTitle("Launch")).toMatchObject({
    scheduledStart: "2026-01-19",
    scheduledFinish: "2026-01-19",
  });
  expect(schedule.finishDate).toBe("2026-01-19");
  expect(schedule.criticalPath).toEqual([launchId, gammaId, betaId, alphaId]);

  // Parallel item has slack; Launch breaches its target date.
  expect(byTitle("Parallel")?.slackWorkingDays).toBe(10);
  expect(
    schedule.conflicts.some((c) => c.itemId === launchId && c.kind === "MILESTONE_TARGET"),
  ).toBe(true);

  // Unestimated item flagged, sequenced zero-duration after Alpha.
  expect(schedule.unestimatedItemIds).toContain(unestimatedId);
  expect(byTitle("Unestimated")?.unscheduledReason).toContain("UNESTIMATED");
  expect(byTitle("Unestimated")?.scheduledStart).toBe("2026-01-12");

  // Determinism: identical inputs -> identical body.
  const calcRes2 = await request.post(`${API}/roadmaps/${roadmapId}/schedule/calculate`, {
    headers,
    data: input,
  });
  expect(await calcRes2.json()).toEqual(schedule);

  // Capacity feasibility: availability 2 in week of 01-05 vs demand 6.
  const planRes = await request.post(`${API}/projects/${projectId}/capacity-plans`, {
    headers,
    data: { name: "Sched Cap", unit: "PERSON_DAYS" },
  });
  const planId = ((await planRes.json()) as { id: string }).id;
  const entryRes = await request.post(`${API}/capacity-plans/${planId}/entries`, {
    headers,
    data: {
      userId: "user-1",
      periodStart: "2026-01-05",
      kind: "AVAILABILITY",
      value: 2,
    },
  });
  expect(entryRes.status()).toBe(201);
  const capRes = await request.post(`${API}/roadmaps/${roadmapId}/schedule/calculate`, {
    headers,
    data: { ...input, capacityPlanId: planId },
  });
  const capSchedule = (await capRes.json()) as { capacityWarnings: string[] };
  expect(capSchedule.capacityWarnings.some((w) => w.includes("2026-01-05"))).toBe(true);

  // Cycle: Delta <-> Echo conflict instead of a hang.
  const deltaId = await createItem({
    title: "Delta",
    itemType: "FEATURE",
    estimateValue: 1,
    estimateUnit: "PERSON_DAYS",
  });
  const echoId = await createItem({
    title: "Echo",
    itemType: "FEATURE",
    estimateValue: 1,
    estimateUnit: "PERSON_DAYS",
  });
  await depend(deltaId, echoId);
  const cycleRes = await request.post(`${API}/roadmap-items/${echoId}/dependencies`, {
    headers,
    data: { targetId: deltaId, direction: "DEPENDS_ON" },
  });
  expect(cycleRes.status()).toBe(400); // authoring-time cycle guard fires first

  // UI: panel calculates and shows finish + critical path + conflict.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  await page
    .getByLabel("Roadmap explorer", { exact: true })
    .getByRole("button", { name: "Schedule Roadmap", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.getByLabel("Roadmap schedule", { exact: true });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await fillSettled(panel.getByLabel(/schedule start date/i), "2026-01-05");
  await panel.getByRole("button", { name: /calculate schedule/i }).click({ timeout: 20_000 });
  await expect(panel).toContainText(/Finish: 2026-01-19/, { timeout: 15_000 });
  await expect(panel).toContainText(/Critical path: Launch → Gamma → Beta → Alpha/);
  await expect(panel).toContainText(/after target date 2026-01-15/);
});

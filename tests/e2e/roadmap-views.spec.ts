import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9 Wave C (3.9.6–3.9.7) — synchronized views (Kanban default with
 * drag status change, Gantt-lite, Now/Next/Later, Timeline, Goal-based),
 * saved views, and item linking (IMPLEMENTS -> requirement) with the
 * initiative progress rollup.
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

test("roadmap views: kanban drag, gantt/nnl/timeline/goal views, links, saved view", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-c-${stamp}@example.com`;
  const wsName = `RmC WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap C User");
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

  // Seed one APPROVED requirement via API (criteriaException satisfies the gate).
  const createdRes = await request.post(`${API}/projects/${projectId}/requirements`, {
    headers,
    data: {
      title: "Patients book appointments online",
      description: "Patients shall book an available appointment in a few steps.",
      criteriaException: true,
    },
  });
  expect(createdRes.status()).toBe(201);
  const reqId = ((await createdRes.json()) as { id: string }).id;
  for (const [lifecycle, expectedVersion] of [
    ["SUBMITTED", 1],
    ["IN_REVIEW", 2],
    ["APPROVED", 3],
  ] as const) {
    const patchRes = await request.patch(`${API}/requirements/${reqId}`, {
      headers,
      data: { lifecycle, expectedVersion },
    });
    expect(patchRes.status(), `walk to ${lifecycle}`).toBe(200);
  }

  // Create the roadmap via UI so the explorer selection flow is exercised.
  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 15_000 });
  await fillSettled(explorer.getByLabel(/new roadmap title/i), "Views Roadmap");
  await explorer.getByRole("button", { name: /create roadmap/i }).click({ timeout: 20_000 });
  await expect(page.getByText(/Created roadmap Views Roadmap \(version 1\)/)).toBeVisible({
    timeout: 15_000,
  });

  const listRes = await request.get(`${API}/projects/${projectId}/roadmaps`, { headers });
  const roadmaps = (await listRes.json()) as Array<{ id: string; title: string }>;
  const roadmap = roadmaps.find((r) => r.title === "Views Roadmap");
  expect(roadmap).toBeTruthy();
  const roadmapId = roadmap!.id;

  // Seed hierarchy via API: Platform initiative with two features.
  const initiativeRes = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
    headers,
    data: { roadmapId, title: "Platform", itemType: "INITIATIVE" },
  });
  expect(initiativeRes.status()).toBe(201);
  const initiativeId = ((await initiativeRes.json()) as { id: string }).id;

  const bookingRes = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
    headers,
    data: {
      roadmapId,
      title: "Booking item",
      itemType: "FEATURE",
      parentId: initiativeId,
      startDate: "2026-01-05T00:00:00.000Z",
      endDate: "2026-03-01T00:00:00.000Z",
      nowNextLater: "NOW",
    },
  });
  expect(bookingRes.status()).toBe(201);
  const bookingId = ((await bookingRes.json()) as { id: string }).id;

  const notifRes = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
    headers,
    data: { roadmapId, title: "Notifications item", itemType: "FEATURE", parentId: initiativeId },
  });
  expect(notifRes.status()).toBe(201);
  const notifId = ((await notifRes.json()) as { id: string }).id;

  // IMPLEMENTS link: Booking item -> approved requirement.
  const linkRes = await request.post(`${API}/roadmap-items/${bookingId}/links`, {
    headers,
    data: { targetId: reqId, linkType: "IMPLEMENTS" },
  });
  expect(linkRes.status()).toBe(201);

  // Reload so the workspace picks up API-seeded items, then re-open Roadmaps.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  await page
    .getByLabel("Roadmap explorer", { exact: true })
    .getByRole("button", { name: "Views Roadmap", exact: true })
    .click({ timeout: 20_000 });

  const views = page.getByLabel("Roadmap views", { exact: true });
  await expect(views).toBeVisible({ timeout: 15_000 });

  // Default KANBAN view: Notifications starts in PROPOSED.
  const proposedColumn = page.getByLabel("View column PROPOSED", { exact: true });
  await expect(proposedColumn.getByText("Notifications item")).toBeVisible({ timeout: 15_000 });

  // Drag Notifications card to PLANNED; persists via the update endpoint.
  await page
    .getByLabel("Plan item Notifications item", { exact: true })
    .dragTo(page.getByLabel("View column PLANNED", { exact: true }), { timeout: 20_000 });
  await expect
    .poll(
      async () => {
        const res = await request.get(`${API}/roadmap-items/${notifId}`, { headers });
        const item = (await res.json()) as { planningStatus: string };
        return item.planningStatus;
      },
      { timeout: 20_000 },
    )
    .toBe("PLANNED");

  // Links panel: select Booking item, see the IMPLEMENTS link.
  await page.getByLabel("Plan item Booking item", { exact: true }).click({ timeout: 15_000 });
  const linksPanel = page.getByLabel("Roadmap item links", { exact: true });
  await expect(linksPanel).toContainText(/IMPLEMENTS/, { timeout: 15_000 });
  await expect(linksPanel).toContainText(/Patients book appointments online/);

  // Progress rollup: select the Platform initiative (0 of 2 completed).
  await page.getByLabel("Plan item Platform", { exact: true }).click({ timeout: 15_000 });
  await expect(linksPanel).toContainText(/Progress: 0\/2 completed \(0%\)/, { timeout: 15_000 });

  // Gantt-lite shows the dated Booking bar.
  await views.getByLabel(/roadmap view type/i).selectOption("GANTT", { timeout: 10_000 });
  await expect(page.getByLabel("Gantt bar Booking item", { exact: true })).toBeVisible({
    timeout: 15_000,
  });

  // Now/Next/Later: Booking sits in NOW.
  await views.getByLabel(/roadmap view type/i).selectOption("NOW_NEXT_LATER", { timeout: 10_000 });
  await expect(
    page.getByLabel("View column NOW", { exact: true }).getByText("Booking item"),
  ).toBeVisible({ timeout: 15_000 });

  // Timeline lists the Booking dates.
  await views.getByLabel(/roadmap view type/i).selectOption("TIMELINE", { timeout: 10_000 });
  await expect(views).toContainText(/2026-01-05/, { timeout: 15_000 });

  // Goal-based: unlinked items group under "No goal".
  await views.getByLabel(/roadmap view type/i).selectOption("GOAL_BASED", { timeout: 10_000 });
  await expect(
    page.getByLabel("View column No goal", { exact: true }).getByText("Booking item"),
  ).toBeVisible({ timeout: 15_000 });

  // Saved view: save the Gantt view, switch away, re-apply it.
  await views.getByLabel(/roadmap view type/i).selectOption("GANTT", { timeout: 10_000 });
  await fillSettled(views.getByLabel(/save view name/i), "My Gantt");
  await views.getByRole("button", { name: /save current view/i }).click({ timeout: 20_000 });
  await views.getByLabel(/roadmap view type/i).selectOption("KANBAN", { timeout: 10_000 });
  await views
    .getByLabel(/saved view/i)
    .selectOption({ label: "My Gantt (GANTT)" }, { timeout: 10_000 });
  await expect(page.getByLabel("Gantt bar Booking item", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
});

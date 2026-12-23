import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9 Wave G (3.9.13) — AI scenario simulation: deterministic
 * what-if deltas over the 3.9.12 engine (canonical untouched), capacity
 * scaling, scenario CRUD, adopt-as-new-roadmap-copy, AI explain over
 * computed deltas (fake provider), and the scenarios panel UI.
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

test("roadmap scenarios: simulate deltas, CRUD, adopt copy, AI explain, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-g-${stamp}@example.com`;
  const wsName = `RmG WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap G User");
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
    data: { title: "Scenario Roadmap" },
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
  const launchId = await createItem({
    title: "Launch",
    itemType: "MILESTONE",
    estimateValue: 1,
    estimateUnit: "PERSON_DAYS",
    targetDate: "2026-01-19T00:00:00.000Z",
  });
  await depend(betaId, alphaId);
  await depend(gammaId, betaId);
  await depend(launchId, gammaId);

  const betaBeforeRes = await request.get(`${API}/roadmap-items/${betaId}`, { headers });
  const betaBefore = (await betaBeforeRes.json()) as { estimateValue: number | null };

  // Ephemeral simulate: Beta +2 working days shifts Launch by 2.
  const simRes = await request.post(`${API}/roadmaps/${roadmapId}/scenarios/simulate`, {
    headers,
    data: {
      assumptions: {
        startDate: "2026-01-05",
        delays: [{ itemId: betaId, extraWorkingDays: 2 }],
      },
    },
  });
  expect(simRes.status()).toBe(201);
  const sim = (await simRes.json()) as {
    deltas: {
      baselineFinish: string | null;
      scenarioFinish: string | null;
      finishShiftWorkingDays: number;
      delayedMilestones: Array<{ itemId: string; title: string; shiftWorkingDays: number }>;
      affectedDependencyCount: number;
    };
  };
  expect(sim.deltas.baselineFinish).toBe("2026-01-19");
  expect(sim.deltas.scenarioFinish).toBe("2026-01-21");
  expect(sim.deltas.finishShiftWorkingDays).toBe(2);
  expect(sim.deltas.delayedMilestones).toHaveLength(1);
  expect(sim.deltas.delayedMilestones[0]).toMatchObject({
    itemId: launchId,
    title: "Launch",
    shiftWorkingDays: 2,
  });
  expect(sim.deltas.affectedDependencyCount).toBe(3);

  // Canonical untouched by simulation.
  const betaAfterRes = await request.get(`${API}/roadmap-items/${betaId}`, { headers });
  const betaAfter = (await betaAfterRes.json()) as { estimateValue: number | null };
  expect(betaAfter.estimateValue).toBe(betaBefore.estimateValue);

  // Capacity scaling: availability 3 warns at baseline, +200% clears it.
  const planRes = await request.post(`${API}/projects/${projectId}/capacity-plans`, {
    headers,
    data: { name: "Scen Cap", unit: "PERSON_DAYS" },
  });
  const planId = ((await planRes.json()) as { id: string }).id;
  await request.post(`${API}/capacity-plans/${planId}/entries`, {
    headers,
    data: { userId: "user-1", periodStart: "2026-01-05", kind: "AVAILABILITY", value: 3 },
  });
  const capSimRes = await request.post(`${API}/roadmaps/${roadmapId}/scenarios/simulate`, {
    headers,
    data: {
      assumptions: {
        startDate: "2026-01-05",
        capacityPlanId: planId,
        capacityChangePercent: 200,
      },
    },
  });
  const capSim = (await capSimRes.json()) as {
    baseline: { capacityWarnings: string[] };
    scenario: { capacityWarnings: string[] };
  };
  expect(capSim.baseline.capacityWarnings.some((w) => w.includes("2026-01-05"))).toBe(true);
  expect(capSim.scenario.capacityWarnings.some((w) => w.includes("2026-01-05"))).toBe(false);

  // Scenario CRUD.
  const createRes = await request.post(`${API}/roadmaps/${roadmapId}/scenarios`, {
    headers,
    data: {
      name: "Delay beta",
      assumptions: {
        startDate: "2026-01-05",
        delays: [{ itemId: betaId, extraWorkingDays: 2 }],
      },
    },
  });
  expect(createRes.status()).toBe(201);
  const scenario = (await createRes.json()) as {
    id: string;
    status: string;
    summary: { finishDate: string | null; delayedMilestoneCount: number } | null;
  };
  expect(scenario.status).toBe("DRAFT");
  expect(scenario.summary).toMatchObject({ finishDate: "2026-01-21", delayedMilestoneCount: 1 });

  const patchRes = await request.patch(`${API}/roadmaps/${roadmapId}/scenarios/${scenario.id}`, {
    headers,
    data: { name: "Delay beta v2" },
  });
  expect(patchRes.status()).toBe(200);
  expect(((await patchRes.json()) as { name: string }).name).toBe("Delay beta v2");

  // AI explain (fake provider): disclaimer + delayed milestone cited.
  const explainRes = await request.post(
    `${API}/roadmaps/${roadmapId}/scenarios/${scenario.id}/explain`,
    { headers, data: {} },
  );
  expect(explainRes.status()).toBe(201);
  const explanation = (await explainRes.json()) as { summary: string; tradeoffs: string[] };
  expect(explanation.summary).toContain("conditional on assumptions");
  expect(explanation.summary).toContain("Launch");

  // Adopt: exclude Gamma + Beta delay fold into estimates, new roadmap only.
  const adoptScenRes = await request.post(`${API}/roadmaps/${roadmapId}/scenarios`, {
    headers,
    data: {
      name: "No gamma",
      assumptions: {
        startDate: "2026-01-05",
        excludeItemIds: [gammaId],
        delays: [{ itemId: betaId, extraWorkingDays: 2 }],
      },
    },
  });
  const adoptScenId = ((await adoptScenRes.json()) as { id: string }).id;
  const adoptRes = await request.post(
    `${API}/roadmaps/${roadmapId}/scenarios/${adoptScenId}/adopt`,
    { headers, data: { title: "Adopted Plan" } },
  );
  expect(adoptRes.status()).toBe(201);
  const adopted = (await adoptRes.json()) as { id: string; title: string };
  expect(adopted.title).toBe("Adopted Plan");

  const adoptedItemsRes = await request.get(`${API}/roadmaps/${adopted.id}/items`, { headers });
  const adoptedItems = (await adoptedItemsRes.json()) as Array<{
    title: string;
    estimateValue: number | null;
  }>;
  expect(adoptedItems.map((i) => i.title).sort()).toEqual(["Alpha", "Beta", "Launch"]);
  expect(adoptedItems.find((i) => i.title === "Beta")?.estimateValue).toBe(5);

  const originalItemsRes = await request.get(`${API}/roadmaps/${roadmapId}/items`, { headers });
  const originalTitles = ((await originalItemsRes.json()) as Array<{ title: string }>).map(
    (i) => i.title,
  );
  expect(originalTitles).toContain("Gamma");

  // UI: panel simulate + save + explain.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  await page
    .getByLabel("Roadmap explorer", { exact: true })
    .getByRole("button", { name: "Scenario Roadmap", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.getByLabel("Roadmap scenarios", { exact: true });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await fillSettled(panel.getByLabel(/scenario start date/i), "2026-01-05");
  await fillSettled(panel.getByLabel(/delay days alpha/i), "2");
  await panel.getByRole("button", { name: /simulate scenario/i }).click({ timeout: 20_000 });
  await expect(panel).toContainText(
    /Baseline finish 2026-01-19 → Scenario finish 2026-01-21 \(\+2d\)/,
    { timeout: 15_000 },
  );
  await fillSettled(panel.getByLabel(/scenario name/i), "UI Delay");
  await panel.getByRole("button", { name: /save scenario/i }).click({ timeout: 20_000 });
  await expect(panel).toContainText(/Saved scenario "UI Delay"/, { timeout: 15_000 });
  await panel.getByRole("button", { name: "UI Delay", exact: true }).click({ timeout: 20_000 });
  await panel.getByRole("button", { name: /explain scenario/i }).click({ timeout: 20_000 });
  await expect(panel).toContainText(/conditional on assumptions/, { timeout: 30_000 });
});

import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9 Wave D (3.9.8–3.9.9) — milestone target vs committed dates,
 * confidence + readiness criteria, derived risk indicators, and
 * dependency intelligence (cycle rejection, critical path, blockers,
 * upstream/downstream) over API + UI panels.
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

test("roadmap dependencies: cycles, critical path, blockers, milestone + readiness UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-d-${stamp}@example.com`;
  const wsName = `RmD WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap D User");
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

  // Roadmap + items via API.
  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers,
    data: { title: "Deps Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  async function createItem(data: Record<string, unknown>): Promise<string> {
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers,
      data: { roadmapId, ...data },
    });
    expect(res.status(), `create item ${String(data.title)}`).toBe(201);
    return ((await res.json()) as { id: string }).id;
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
    estimateValue: 7,
    estimateUnit: "PERSON_DAYS",
  });
  const launchId = await createItem({
    title: "Launch",
    itemType: "MILESTONE",
    targetDate: "2026-01-10T00:00:00.000Z",
    committedDate: "2026-02-01T00:00:00.000Z",
    dateConfidence: "MEDIUM",
  });
  // Readiness criteria ride the update schema (create schema is narrower).
  const launchPatch = await request.patch(`${API}/roadmap-items/${launchId}`, {
    headers,
    data: {
      readinessCriteria: [{ id: "c1", text: "Design signed off", done: true }],
      expectedVersion: 1,
    },
  });
  expect(launchPatch.status()).toBe(200);

  // Chain: Beta -> Alpha, Gamma -> Beta (dependent -> dependency).
  const dep1 = await request.post(`${API}/roadmap-items/${betaId}/dependencies`, {
    headers,
    data: { targetId: alphaId, direction: "DEPENDS_ON" },
  });
  expect(dep1.status()).toBe(201);
  const dep2 = await request.post(`${API}/roadmap-items/${gammaId}/dependencies`, {
    headers,
    data: { targetId: betaId, direction: "DEPENDS_ON" },
  });
  expect(dep2.status()).toBe(201);

  // Cycle + self-dependency rejected.
  const cycle = await request.post(`${API}/roadmap-items/${alphaId}/dependencies`, {
    headers,
    data: { targetId: gammaId, direction: "DEPENDS_ON" },
  });
  expect(cycle.status()).toBe(400);
  const self = await request.post(`${API}/roadmap-items/${alphaId}/dependencies`, {
    headers,
    data: { targetId: alphaId, direction: "DEPENDS_ON" },
  });
  expect(self.status()).toBe(400);

  // Cross-roadmap dependency rejected.
  const otherRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers,
    data: { title: "Other Roadmap" },
  });
  const otherRoadmapId = ((await otherRes.json()) as { id: string }).id;
  const deltaRes = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
    headers,
    data: { roadmapId: otherRoadmapId, title: "Delta", itemType: "FEATURE" },
  });
  const deltaId = ((await deltaRes.json()) as { id: string }).id;
  const cross = await request.post(`${API}/roadmap-items/${alphaId}/dependencies`, {
    headers,
    data: { targetId: deltaId, direction: "DEPENDS_ON" },
  });
  expect(cross.status()).toBe(400);

  // Gamma IN_PROGRESS with incomplete Beta -> blocker.
  const gammaPatch = await request.patch(`${API}/roadmap-items/${gammaId}`, {
    headers,
    data: { planningStatus: "IN_PROGRESS", expectedVersion: 1 },
  });
  expect(gammaPatch.status()).toBe(200);

  // Analysis: critical path Gamma->Beta->Alpha, upstream/downstream, blocker.
  const analysisRes = await request.get(`${API}/roadmaps/${roadmapId}/dependency-analysis`, {
    headers,
  });
  expect(analysisRes.status()).toBe(200);
  const analysis = (await analysisRes.json()) as {
    hasCycle: boolean;
    criticalPath: string[];
    blockers: Array<{ itemId: string; blockedBy: Array<{ itemId: string }> }>;
    items: Array<{ itemId: string; upstream: string[]; downstream: string[] }>;
  };
  expect(analysis.hasCycle).toBe(false);
  expect(analysis.criticalPath).toEqual([gammaId, betaId, alphaId]);
  expect(analysis.blockers).toHaveLength(1);
  expect(analysis.blockers[0].itemId).toBe(gammaId);
  expect(analysis.blockers[0].blockedBy.map((b) => b.itemId)).toEqual([betaId]);
  const gammaAnalysis = analysis.items.find((i) => i.itemId === gammaId);
  expect(gammaAnalysis?.upstream).toEqual(expect.arrayContaining([betaId, alphaId]));
  const alphaAnalysis = analysis.items.find((i) => i.itemId === alphaId);
  expect(alphaAnalysis?.downstream).toEqual(expect.arrayContaining([betaId, gammaId]));

  // UI: open Roadmaps, select roadmap + Gamma card.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  await page
    .getByLabel("Roadmap explorer", { exact: true })
    .getByRole("button", { name: "Deps Roadmap", exact: true })
    .click({ timeout: 20_000 });
  await page.getByLabel("Plan item Gamma", { exact: true }).click({ timeout: 20_000 });

  const depsPanel = page.getByLabel("Roadmap dependencies", { exact: true });
  await expect(depsPanel).toContainText(/Depends on Beta/, { timeout: 15_000 });
  await expect(depsPanel).toContainText(/Critical path: Gamma → Beta → Alpha/);
  await expect(depsPanel).toContainText(/Blocked: Gamma by Beta/);

  // Add Gamma -> Launch dependency via UI, then remove the Beta edge.
  await depsPanel
    .getByLabel(/dependency direction/i)
    .selectOption("DEPENDS_ON", { timeout: 10_000 });
  await depsPanel
    .getByLabel(/dependency target/i)
    .selectOption({ label: "Launch (MILESTONE)" }, { timeout: 10_000 });
  await depsPanel.getByRole("button", { name: /add dependency/i }).click({ timeout: 20_000 });
  await expect(depsPanel).toContainText(/Depends on Launch/, { timeout: 15_000 });
  await depsPanel
    .getByRole("button", { name: /remove dependency Beta/i })
    .click({ timeout: 20_000 });
  await expect(depsPanel).not.toContainText(/Depends on Beta/, { timeout: 15_000 });

  // Milestone panel: past target date flags the overdue risk indicator.
  await page.getByLabel("Plan item Launch", { exact: true }).click({ timeout: 20_000 });
  const milestonePanel = page.getByLabel("Milestone and readiness", { exact: true });
  await expect(milestonePanel).toContainText(/Overdue target date/, { timeout: 15_000 });
  await expect(milestonePanel.getByLabel(/target date/i)).toHaveValue("2026-01-10", {
    timeout: 15_000,
  });

  // Raise confidence + save dates; add a readiness criterion + save.
  await milestonePanel.getByLabel(/date confidence/i).selectOption("HIGH", { timeout: 10_000 });
  await milestonePanel
    .getByRole("button", { name: /save milestone dates/i })
    .click({ timeout: 20_000 });
  await expect(milestonePanel).toContainText(/Saved milestone dates \(version \d+\)/, {
    timeout: 15_000,
  });

  await fillSettled(milestonePanel.getByLabel(/new readiness criterion/i), "Legal review");
  await milestonePanel.getByRole("button", { name: /add criterion/i }).click({ timeout: 20_000 });
  await milestonePanel.getByRole("button", { name: /save readiness/i }).click({ timeout: 20_000 });
  await expect(milestonePanel).toContainText(/Saved readiness criteria \(version \d+\)/, {
    timeout: 15_000,
  });

  // API verification of persisted milestone state.
  const launchRes = await request.get(`${API}/roadmap-items/${launchId}`, { headers });
  const launch = (await launchRes.json()) as {
    dateConfidence: string | null;
    committedDate: string | null;
    readinessCriteria: Array<{ text: string; done: boolean }>;
  };
  expect(launch.dateConfidence).toBe("HIGH");
  expect(launch.committedDate).toContain("2026-02-01");
  expect(launch.readinessCriteria.map((c) => c.text)).toEqual([
    "Design signed off",
    "Legal review",
  ]);
});

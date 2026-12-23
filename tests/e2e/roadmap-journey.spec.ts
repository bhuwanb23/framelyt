import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.9.22 (Wave P) — §26 end-to-end journey: SaaS CRM MVP across
 * the full Roadmap Studio surface in dependency order:
 * create → import → generate → schedule → visualize →
 * simulate → baseline → change → apply → export → restore → security.
 * AI steps use the deterministic fake provider (suite env-pinned).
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
type Hdrs = { Cookie: string };

async function signupViaApi(name: string, email: string): Promise<Hdrs> {
  const ctx = await pwRequest.newContext();
  try {
    const res = await ctx.post(`${API}/auth/sign-up/email`, {
      data: { name, email, password: "TestPass123!" },
    });
    expect([200, 201], `signup ${email}`).toContain(res.status());
    const setCookie = res.headers()["set-cookie"] ?? "";
    const Cookie = setCookie
      .split(/,(?=\s*[^;]+?=)/)
      .map((c) => c.split(";")[0]!.trim())
      .filter(Boolean)
      .join("; ");
    expect(Cookie).toBeTruthy();
    return { Cookie };
  } finally {
    await ctx.dispose();
  }
}

test("roadmap journey: SaaS CRM MVP create→import→generate→schedule→visualize→simulate→baseline→change→apply→export→restore→security", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `rm-p-${stamp}@example.com`;
  const wsName = `RmP WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap P User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "CRM Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("CRM Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const wsList = await request.get(`${API}/workspaces`, { headers: owner });
  const workspaces = (await wsList.json()) as Array<{ id: string; name: string }>;
  const workspaceId = workspaces.find((w) => w.name === wsName)!.id;
  const viewer = await signupViaApi("Roadmap P Viewer", `rm-p-viewer-${stamp}@example.com`);
  const addRes = await request.post(`${API}/workspaces/${workspaceId}/members`, {
    headers: owner,
    data: { email: `rm-p-viewer-${stamp}@example.com`, role: "viewer" },
  });
  expect(addRes.status()).toBe(201);
  const outsider = await signupViaApi("Roadmap P Outsider", `rm-p-out-${stamp}@example.com`);

  // 1) CREATE roadmap + CRM MVP items with estimates and dates.
  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers: owner,
    data: { title: "CRM MVP Launch" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  const mkItem = async (title: string, itemType: string, days: number, startDay: number) => {
    const start = new Date(Date.UTC(2026, 0, 5) + startDay * 86_400_000).toISOString();
    const end = new Date(Date.UTC(2026, 0, 5) + (startDay + days) * 86_400_000).toISOString();
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers: owner,
      data: {
        roadmapId,
        title,
        itemType,
        estimateValue: days,
        estimateUnit: "PERSON_DAYS",
        startDate: start,
        endDate: end,
      },
    });
    expect(res.status(), `create ${title}`).toBe(201);
    return (await res.json()) as { id: string; version: number };
  };
  const discovery = await mkItem("Discovery", "FEATURE", 2, 0);
  const auth = await mkItem("Auth", "FEATURE", 5, 2);
  const contacts = await mkItem("Contacts", "FEATURE", 5, 7);
  const pipeline = await mkItem("Pipeline", "FEATURE", 5, 12);
  const billing = await mkItem("Billing", "FEATURE", 3, 17);
  const launch = await mkItem("Beta Launch", "MILESTONE", 1, 20);

  // 2) IMPORT additional items.
  const importRes = await request.post(`${API}/roadmaps/${roadmapId}/items/import`, {
    headers: owner,
    data: {
      items: [
        { title: "Reports", itemType: "FEATURE", estimateValue: 2, estimateUnit: "PERSON_DAYS" },
        {
          title: "Onboarding emails",
          itemType: "FEATURE",
          estimateValue: 1,
          estimateUnit: "PERSON_DAYS",
        },
      ],
    },
  });
  expect(importRes.status()).toBe(201);

  // 3) GENERATE: fake-provider preview → apply into a new roadmap.
  const previewRes = await request.post(`${API}/projects/${projectId}/roadmaps/generate-preview`, {
    headers: owner,
    data: { prompt: "SaaS CRM MVP launch roadmap" },
  });
  expect(previewRes.status()).toBe(201);
  const preview = await previewRes.json();
  const applyRes = await request.post(`${API}/projects/${projectId}/roadmaps/generate-apply`, {
    headers: owner,
    data: { preview },
  });
  expect(applyRes.status()).toBe(201);
  const generatedId = ((await applyRes.json()) as { id: string }).id;
  const genItemsRes = await request.get(`${API}/roadmaps/${generatedId}/items`, { headers: owner });
  expect(genItemsRes.status()).toBe(200);
  expect(((await genItemsRes.json()) as unknown[]).length).toBeGreaterThanOrEqual(1);

  // 4) SCHEDULE: dependency chain + CPM calculate.
  const chain: Array<[string, string]> = [
    [auth.id, discovery.id],
    [contacts.id, auth.id],
    [pipeline.id, contacts.id],
    [billing.id, pipeline.id],
    [launch.id, billing.id],
  ];
  for (const [from, to] of chain) {
    const depRes = await request.post(`${API}/roadmap-items/${from}/dependencies`, {
      headers: owner,
      data: { targetId: to, direction: "DEPENDS_ON" },
    });
    expect(depRes.status(), `dep ${from}`).toBe(201);
  }
  const schedRes = await request.post(`${API}/roadmaps/${roadmapId}/schedule/calculate`, {
    headers: owner,
    data: { startDate: "2026-01-05" },
  });
  expect(schedRes.status()).toBe(201);
  const sched = (await schedRes.json()) as {
    finishDate: string;
    criticalPath: string[];
    items: Array<{ itemId: string; scheduledFinish: string }>;
  };
  expect(sched.finishDate > "2026-01-05").toBe(true);
  expect(sched.criticalPath).toContain(launch.id);
  const launchSched = sched.items.find((i) => i.itemId === launch.id)!;
  expect(launchSched.scheduledFinish).toBe(sched.finishDate);

  // 5) VISUALIZE: Gantt renders dated bars in the UI.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await explorer
    .getByRole("button", { name: "CRM MVP Launch", exact: true })
    .click({ timeout: 20_000 });
  const views = page.getByLabel("Roadmap views", { exact: true });
  await views
    .getByLabel("Roadmap view type", { exact: true })
    .selectOption("GANTT", { timeout: 20_000 });
  await expect(page.locator(`[data-gantt-bar="${auth.id}"]`)).toBeVisible({ timeout: 20_000 });

  // 6) SIMULATE: Auth slips 3 working days; persist the scenario.
  // Give the launch milestone a target equal to the baseline finish so
  // the delay surfaces as a delayed milestone in scenario deltas.
  const launchNow = (await (
    await request.get(`${API}/roadmap-items/${launch.id}`, { headers: owner })
  ).json()) as { version: number };
  const targetRes = await request.patch(`${API}/roadmap-items/${launch.id}`, {
    headers: owner,
    data: { targetDate: "2026-02-02T00:00:00.000Z", expectedVersion: launchNow.version },
  });
  expect(targetRes.status()).toBe(200);
  const simRes = await request.post(`${API}/roadmaps/${roadmapId}/scenarios/simulate`, {
    headers: owner,
    data: { assumptions: { delays: [{ itemId: auth.id, extraWorkingDays: 3 }] } },
  });
  expect(simRes.status()).toBe(201);
  const sim = (await simRes.json()) as {
    deltas: { finishShiftWorkingDays: number; delayedMilestones: Array<{ itemId: string }> };
  };
  expect(sim.deltas.finishShiftWorkingDays).toBe(3);
  expect(sim.deltas.delayedMilestones.some((m) => m.itemId === launch.id)).toBe(true);
  const scenRes = await request.post(`${API}/roadmaps/${roadmapId}/scenarios`, {
    headers: owner,
    data: {
      name: "Auth slips 3d",
      assumptions: { delays: [{ itemId: auth.id, extraWorkingDays: 3 }] },
    },
  });
  expect(scenRes.status()).toBe(201);
  const scenarioId = ((await scenRes.json()) as { id: string }).id;

  // 7) BASELINE: approve lifecycle, snapshot.
  const rmNow = (await (
    await request.get(`${API}/roadmaps/${roadmapId}`, { headers: owner })
  ).json()) as { version: number };
  const t1 = await request.post(`${API}/roadmaps/${roadmapId}/lifecycle`, {
    headers: owner,
    data: { action: "IN_REVIEW", expectedVersion: rmNow.version },
  });
  expect(t1.status()).toBe(201);
  const t2 = await request.post(`${API}/roadmaps/${roadmapId}/lifecycle`, {
    headers: owner,
    data: { action: "APPROVED", expectedVersion: rmNow.version + 1 },
  });
  expect(t2.status()).toBe(201);
  const baseRes = await request.post(`${API}/roadmaps/${roadmapId}/baselines`, {
    headers: owner,
    data: { name: "CRM MVP Baseline" },
  });
  expect(baseRes.status()).toBe(201);
  const baselineId = ((await baseRes.json()) as { id: string }).id;

  // 8) CHANGE canonical: rename Billing.
  const billingNow = (await (
    await request.get(`${API}/roadmap-items/${billing.id}`, { headers: owner })
  ).json()) as { version: number };
  const patchRes = await request.patch(`${API}/roadmap-items/${billing.id}`, {
    headers: owner,
    data: { title: "Billing v2", expectedVersion: billingNow.version },
  });
  expect(patchRes.status()).toBe(200);

  // 9) APPLY the scenario into a new adopted roadmap.
  const adoptRes = await request.post(
    `${API}/roadmaps/${roadmapId}/scenarios/${scenarioId}/adopt`,
    {
      headers: owner,
      data: { title: "CRM MVP (Auth slips)" },
    },
  );
  expect(adoptRes.status()).toBe(201);
  const adoptedId = ((await adoptRes.json()) as { id: string }).id;
  expect(adoptedId).not.toBe(roadmapId);

  // 10) EXPORT: canonical shows the change, baseline freezes the original.
  const exportRes = await request.get(
    `${API}/roadmaps/${roadmapId}/export?format=JSON&audience=ENGINEERING`,
    { headers: owner },
  );
  expect(exportRes.status()).toBe(200);
  const canonical = (await exportRes.json()) as { items: Array<{ title: string }> };
  expect(canonical.items.map((i) => i.title)).toContain("Billing v2");
  const baseExportRes = await request.get(
    `${API}/roadmaps/${roadmapId}/export?format=JSON&audience=ENGINEERING&baselineId=${baselineId}`,
    { headers: owner },
  );
  expect(baseExportRes.status()).toBe(200);
  const baselineDoc = (await baseExportRes.json()) as { items: Array<{ title: string }> };
  expect(baselineDoc.items.map((i) => i.title)).toContain("Billing");
  expect(baselineDoc.items.map((i) => i.title)).not.toContain("Billing v2");

  // 11) RESTORE the baseline copy-forward into canonical.
  const restoreRes = await request.post(
    `${API}/roadmaps/${roadmapId}/baselines/${baselineId}/restore`,
    {
      headers: owner,
      data: {},
    },
  );
  expect(restoreRes.status()).toBe(201);
  const itemsNowRes = await request.get(`${API}/roadmaps/${roadmapId}/items`, { headers: owner });
  const titlesNow = ((await itemsNowRes.json()) as Array<{ title: string }>).map((i) => i.title);
  expect(titlesNow).toContain("Billing");
  expect(titlesNow).not.toContain("Billing v2");

  // 12) SECURITY: viewer write 403, outsider read 404, anon 401.
  const viewerPatch = await request.patch(`${API}/roadmap-items/${billing.id}`, {
    headers: viewer,
    data: { title: "Viewer Hack", expectedVersion: 1 },
  });
  expect(viewerPatch.status()).toBe(403);
  const outsiderGet = await request.get(`${API}/roadmaps/${roadmapId}`, { headers: outsider });
  expect(outsiderGet.status()).toBe(404);
  const anonGet = await request.get(`${API}/roadmaps/${roadmapId}`);
  expect(anonGet.status()).toBe(401);
});

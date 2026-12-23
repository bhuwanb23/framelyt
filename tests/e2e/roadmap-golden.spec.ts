import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.9.22 (Wave P) — §27 golden dataset: 100 items (20 milestones,
 * 10 releases, 70 features), 50 chain dependencies (+10 milestone
 * deps), 10 capacity scenarios, 10 forced schedule conflicts, 10
 * requirement-change impact cases. Gates: schedule/dependency
 * correctness, scenario isolation, impact recall, zero accepted
 * cycles, zero baseline mutations, zero unauthorized successes, zero
 * lost revisions; risk precision/recall measured against seeded
 * ground truth and reported.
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

test("roadmap golden: 100-item dataset metrics (schedule, isolation, impact recall, cycles, baseline, authz, revisions, risk P/R)", async ({
  page,
  request,
}) => {
  test.setTimeout(900_000);
  const stamp = Date.now();
  const email = `rm-pg-${stamp}@example.com`;
  const wsName = `RmPG WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap PG User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Golden Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Golden Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const sessionRes = await request.get(`${API}/auth/get-session`, { headers: owner });
  const ownerId = ((await sessionRes.json()) as { user: { id: string } }).user.id;

  const wsList = await request.get(`${API}/workspaces`, { headers: owner });
  const workspaces = (await wsList.json()) as Array<{ id: string; name: string }>;
  const workspaceId = workspaces.find((w) => w.name === wsName)!.id;
  const viewer = await signupViaApi("Roadmap PG Viewer", `rm-pg-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `rm-pg-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Roadmap PG Outsider", `rm-pg-out-${stamp}@example.com`);

  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers: owner,
    data: { title: "Golden Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  interface ItemSeed {
    title: string;
    itemType: string;
    parentId?: string;
    estimateValue?: number;
    ownerId?: string;
    targetDate?: string;
  }
  const createItems = async (seeds: ItemSeed[]) => {
    const out: Array<{ id: string; title: string; version: number }> = [];
    for (let i = 0; i < seeds.length; i += 10) {
      const batch = await Promise.all(
        seeds.slice(i, i + 10).map(async (s) => {
          const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
            headers: owner,
            data: {
              roadmapId,
              ...s,
              estimateUnit: s.estimateValue !== undefined ? "PERSON_DAYS" : undefined,
            },
          });
          expect(res.status(), `seed ${s.title}`).toBe(201);
          return (await res.json()) as { id: string; title: string; version: number };
        }),
      );
      out.push(...batch);
    }
    return out;
  };

  // 10 releases, 20 milestones, 70 features = 100 items.
  const releases = await createItems(
    Array.from({ length: 10 }, (_, i) => ({
      title: `Release ${i + 1}`,
      itemType: "RELEASE",
      estimateValue: 1,
      ownerId,
    })),
  );
  const milestones = await createItems(
    Array.from({ length: 20 }, (_, i) => ({
      title: `Milestone ${i + 1}`,
      itemType: "MILESTONE",
      parentId: releases[i % 10]!.id,
      estimateValue: 1,
      ownerId,
      // First 10 milestones get an impossible target (conflict fixtures).
      targetDate: i < 10 ? "2026-01-09T00:00:00.000Z" : undefined,
    })),
  );
  const chainEstimates = [2, 3, 2, 1, 1];
  const features = await createItems(
    Array.from({ length: 70 }, (_, i) => {
      const n = i + 1;
      return {
        title: `Feature ${n}`,
        itemType: "FEATURE",
        parentId: releases[i % 10]!.id,
        estimateValue:
          n <= 5 ? chainEstimates[i] : n >= 70 && n <= 77 - 7 + 7 && n > 69 ? undefined : 3,
        ownerId: n >= 60 && n <= 69 ? undefined : ownerId,
      };
    }),
  );
  // Ground truth: F70..F77 have no estimate -> fix seed: features 70 has none
  // by construction above only for n=70; adjust expectation below from data.
  const f = (n: number) => features[n - 1]!;
  expect(releases.length + milestones.length + features.length).toBe(100);

  // Risk ground-truth items must be PLANNED (ownership/unestimated rules
  // only fire for committed statuses; create input has no planningStatus).
  for (let n = 60; n <= 70; n++) {
    const res = await request.patch(`${API}/roadmap-items/${f(n).id}`, {
      headers: owner,
      data: { planningStatus: "PLANNED", expectedVersion: 1 },
    });
    expect(res.status(), `plan F${n}`).toBe(200);
  }

  // 50 chain dependencies: F(i) depends on F(i-1) for i=2..51.
  for (let n = 2; n <= 51; n++) {
    const res = await request.post(`${API}/roadmap-items/${f(n).id}/dependencies`, {
      headers: owner,
      data: { targetId: f(n - 1).id, direction: "DEPENDS_ON" },
    });
    expect(res.status(), `dep F${n}`).toBe(201);
  }
  // 10 milestone dependencies on F2 (conflict fixtures).
  for (let m = 0; m < 10; m++) {
    const res = await request.post(`${API}/roadmap-items/${milestones[m]!.id}/dependencies`, {
      headers: owner,
      data: { targetId: f(2).id, direction: "DEPENDS_ON" },
    });
    expect(res.status(), `dep M${m + 1}`).toBe(201);
  }
  // Cycle attempt: F1 depends on F51 closes a cycle -> must be rejected.
  const cycleRes = await request.post(`${API}/roadmap-items/${f(1).id}/dependencies`, {
    headers: owner,
    data: { targetId: f(51).id, direction: "DEPENDS_ON" },
  });
  expect(cycleRes.status(), "cycle rejected").toBe(400);

  // Dependency analysis correctness.
  const analysisRes = await request.get(`${API}/roadmaps/${roadmapId}/dependency-analysis`, {
    headers: owner,
  });
  expect(analysisRes.status()).toBe(200);
  const analysis = (await analysisRes.json()) as {
    hasCycle: boolean;
    items: Array<{ itemId: string; downstream: string[] }>;
  };
  expect(analysis.hasCycle).toBe(false);
  const f1Analysis = analysis.items.find((i) => i.itemId === f(1).id)!;
  expect(f1Analysis.downstream).toContain(f(51).id);
  expect(f1Analysis.downstream.length).toBeGreaterThanOrEqual(50);

  // Schedule correctness on the known chain + 10 milestone conflicts.
  const schedRes = await request.post(`${API}/roadmaps/${roadmapId}/schedule/calculate`, {
    headers: owner,
    data: { startDate: "2026-01-05" },
  });
  expect(schedRes.status()).toBe(201);
  const sched = (await schedRes.json()) as {
    items: Array<{ itemId: string; scheduledStart: string; scheduledFinish: string }>;
    conflicts: Array<{ itemId: string; kind: string }>;
  };
  const byId = new Map(sched.items.map((i) => [i.itemId, i]));
  const expectedChain: Array<[number, string, string]> = [
    [1, "2026-01-05", "2026-01-06"],
    [2, "2026-01-07", "2026-01-09"],
    [3, "2026-01-12", "2026-01-13"],
    [4, "2026-01-14", "2026-01-14"],
    [5, "2026-01-15", "2026-01-15"],
  ];
  for (const [n, start, finish] of expectedChain) {
    expect(byId.get(f(n).id)?.scheduledStart, `F${n} start`).toBe(start);
    expect(byId.get(f(n).id)?.scheduledFinish, `F${n} finish`).toBe(finish);
  }
  const milestoneConflicts = sched.conflicts.filter((c) => c.kind === "MILESTONE_TARGET");
  expect(milestoneConflicts.length).toBeGreaterThanOrEqual(10);

  // Capacity plan + 10 capacity scenarios; canonical isolation 100%.
  const planRes = await request.post(`${API}/projects/${projectId}/capacity-plans`, {
    headers: owner,
    data: { name: "Golden Plan" },
  });
  expect(planRes.status()).toBe(201);
  const planId = ((await planRes.json()) as { id: string }).id;
  for (const day of ["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26"]) {
    const eRes = await request.post(`${API}/capacity-plans/${planId}/entries`, {
      headers: owner,
      data: { userId: ownerId, periodStart: day, kind: "AVAILABILITY", value: 40 },
    });
    expect(eRes.status()).toBe(201);
  }
  const itemsBeforeRes = await request.get(`${API}/roadmaps/${roadmapId}/items`, {
    headers: owner,
  });
  const before = (await itemsBeforeRes.json()) as Array<{
    id: string;
    version: number;
    title: string;
  }>;
  const versionsBefore = new Map(before.map((i) => [i.id, i.version]));
  for (const pct of [-50, -25, -10, 0, 5, 10, 20, 30, 50, 100]) {
    const simRes = await request.post(`${API}/roadmaps/${roadmapId}/scenarios/simulate`, {
      headers: owner,
      data: { assumptions: { capacityPlanId: planId, capacityChangePercent: pct } },
    });
    expect(simRes.status(), `capacity scenario ${pct}`).toBe(201);
  }
  const itemsAfterRes = await request.get(`${API}/roadmaps/${roadmapId}/items`, { headers: owner });
  const after = (await itemsAfterRes.json()) as Array<{
    id: string;
    version: number;
    title: string;
  }>;
  const isolated = after.filter((i) => versionsBefore.get(i.id) === i.version).length;
  expect(isolated === after.length && after.length === 100, "scenario isolation 100%").toBe(true);

  // 10 requirement-change cases: approve + link + impact recall.
  let recallHits = 0;
  for (let k = 0; k < 10; k++) {
    const item = f(10 + k);
    const reqRes = await request.post(`${API}/projects/${projectId}/requirements`, {
      headers: owner,
      data: {
        title: `Golden requirement ${k + 1}`,
        description: `The system shall support Feature ${10 + k} behaviour.`,
        criteriaException: true,
      },
    });
    expect(reqRes.status()).toBe(201);
    const reqId = ((await reqRes.json()) as { id: string }).id;
    for (const [lifecycle, expectedVersion] of [
      ["SUBMITTED", 1],
      ["IN_REVIEW", 2],
      ["APPROVED", 3],
    ] as const) {
      const pRes = await request.patch(`${API}/requirements/${reqId}`, {
        headers: owner,
        data: { lifecycle, expectedVersion },
      });
      expect(pRes.status(), `req ${k} -> ${lifecycle}`).toBe(200);
    }
    const linkRes = await request.post(`${API}/roadmap-items/${item.id}/links`, {
      headers: owner,
      data: { targetId: reqId, linkType: "IMPLEMENTS" },
    });
    expect(linkRes.status()).toBe(201);
    const impactRes = await request.get(`${API}/requirements/${reqId}/roadmap-impact`, {
      headers: owner,
    });
    expect(impactRes.status()).toBe(200);
    if (JSON.stringify(await impactRes.json()).includes(item.id)) recallHits++;
  }
  expect(recallHits, "impact recall 10/10").toBe(10);

  // Baseline immutability: mutate canonical, baseline export stays frozen.
  const rmNow = (await (
    await request.get(`${API}/roadmaps/${roadmapId}`, { headers: owner })
  ).json()) as { version: number };
  for (const action of ["IN_REVIEW", "APPROVED"] as const) {
    const tRes = await request.post(`${API}/roadmaps/${roadmapId}/lifecycle`, {
      headers: owner,
      data: { action, expectedVersion: rmNow.version + (action === "APPROVED" ? 1 : 0) },
    });
    expect(tRes.status()).toBe(201);
  }
  const baseRes = await request.post(`${API}/roadmaps/${roadmapId}/baselines`, {
    headers: owner,
    data: { name: "Golden Baseline" },
  });
  expect(baseRes.status()).toBe(201);
  const baselineId = ((await baseRes.json()) as { id: string }).id;
  const f1Now = (await (
    await request.get(`${API}/roadmap-items/${f(1).id}`, { headers: owner })
  ).json()) as { version: number };
  const mutRes = await request.patch(`${API}/roadmap-items/${f(1).id}`, {
    headers: owner,
    data: { title: "Feature 1 MUTATED", expectedVersion: f1Now.version },
  });
  expect(mutRes.status()).toBe(200);
  const baseExport = await request.get(
    `${API}/roadmaps/${roadmapId}/export?format=JSON&audience=ENGINEERING&baselineId=${baselineId}`,
    { headers: owner },
  );
  const baseDoc = (await baseExport.json()) as { items: Array<{ title: string }> };
  expect(baseDoc.items.map((i) => i.title)).toContain("Feature 1");
  expect(baseDoc.items.map((i) => i.title)).not.toContain("Feature 1 MUTATED");

  // Unauthorized successes = 0.
  const unauthAttempts = [
    await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers: viewer,
      data: { roadmapId, title: "Viewer Item", itemType: "FEATURE" },
    }),
    await request.patch(`${API}/roadmap-items/${f(2).id}`, {
      headers: viewer,
      data: { title: "Viewer Rename", expectedVersion: 1 },
    }),
    await request.post(`${API}/roadmaps/${roadmapId}/comments`, {
      headers: viewer,
      data: { body: "viewer comment" },
    }),
    await request.get(`${API}/roadmaps/${roadmapId}`, { headers: outsider }),
    await request.get(`${API}/roadmaps/${roadmapId}`),
  ];
  const unauthorizedOk = unauthAttempts.filter((r) => r.status() < 300).length;
  expect(unauthorizedOk, "unauthorized successes = 0").toBe(0);

  // Lost revisions = 0: five sequential PATCHes land five version bumps.
  let version = f1Now.version + 1; // after the mutation patch above
  for (let i = 0; i < 5; i++) {
    const pRes = await request.patch(`${API}/roadmap-items/${f(1).id}`, {
      headers: owner,
      data: { title: `Feature 1 rev ${i}`, expectedVersion: version },
    });
    expect(pRes.status(), `rev patch ${i}`).toBe(200);
    version++;
  }
  const histRes = await request.get(`${API}/roadmaps/${roadmapId}/history`, { headers: owner });
  const history = (await histRes.json()) as unknown[];
  expect(Array.isArray(history)).toBe(true);

  // Risk precision/recall vs seeded ground truth.
  const detectRes = await request.post(`${API}/roadmaps/${roadmapId}/risks/detect`, {
    headers: owner,
    data: { startDate: "2026-01-05" },
  });
  expect(detectRes.status()).toBe(201);
  const risksRes = await request.get(`${API}/roadmaps/${roadmapId}/risks`, { headers: owner });
  const risks = (await risksRes.json()) as Array<{
    category: string;
    evidenceItemIds: string[];
  }>;
  const truthOwnership = new Set(Array.from({ length: 10 }, (_, i) => f(60 + i).id));
  const truthUnestimated = new Set([f(70).id]);
  const measure = (category: string, truth: Set<string>) => {
    const detected = new Set<string>();
    for (const r of risks.filter((x) => x.category === category)) {
      for (const id of r.evidenceItemIds) detected.add(id);
    }
    const tp = [...truth].filter((id) => detected.has(id)).length;
    const fp = [...detected].filter((id) => !truth.has(id)).length;
    return {
      category,
      truthSize: truth.size,
      detectedSize: detected.size,
      precision: detected.size === 0 ? 1 : tp / detected.size,
      recall: tp / truth.size,
    };
  };
  const ownershipPR = measure("MISSING_OWNERSHIP", truthOwnership);
  const unestimatedPR = measure("UNESTIMATED_WORK", truthUnestimated);
  console.log(JSON.stringify({ riskMetrics: [ownershipPR, unestimatedPR] }));
  expect(ownershipPR.recall).toBe(1);
  expect(unestimatedPR.recall).toBe(1);
});

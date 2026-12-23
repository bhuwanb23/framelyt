import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.9.21 (Wave O) — hardening: executable authorization matrix
 * across every roadmap route family for owner/member/viewer/outsider/
 * anon (viewer reads 200 / writes 403, outsider 404, anon 401; the
 * public share view is the sole unauthenticated exception), agent
 * tools gated as the caller, plus reliability semantics (stale
 * version 409, idempotent share revoke). Performance sanity lives in
 * the Wave O probe (brag-output/work/req39-waveo-perf.mjs).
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

test("roadmap hardening: authz matrix owner/member/viewer/outsider/anon + reliability semantics", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `rm-o-${stamp}@example.com`;
  const wsName = `RmO WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap O User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Hardening Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Hardening Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const anon: Hdrs = { Cookie: "" };
  const noCookie = (h: Hdrs) => (h.Cookie ? { headers: h } : {});

  const wsList = await request.get(`${API}/workspaces`, { headers: owner });
  const workspaces = (await wsList.json()) as Array<{ id: string; name: string }>;
  const workspaceId = workspaces.find((w) => w.name === wsName)!.id;

  const addMember = async (name: string, em: string, role: string): Promise<Hdrs> => {
    const h = await signupViaApi(name, em);
    const res = await request.post(`${API}/workspaces/${workspaceId}/members`, {
      headers: owner,
      data: { email: em, role },
    });
    expect(res.status(), `add ${role}`).toBe(201);
    return h;
  };
  const member = await addMember("Roadmap O Member", `rm-o-member-${stamp}@example.com`, "member");
  const viewer = await addMember("Roadmap O Viewer", `rm-o-viewer-${stamp}@example.com`, "viewer");
  const outsider = await signupViaApi("Roadmap O Outsider", `rm-o-out-${stamp}@example.com`);

  const sessionOf = async (h: Hdrs): Promise<string> => {
    const res = await request.get(`${API}/auth/get-session`, { headers: h });
    expect(res.status()).toBe(200);
    return ((await res.json()) as { user: { id: string } }).user.id;
  };
  const ownerId = await sessionOf(owner);
  const memberId = await sessionOf(member);

  const call = (h: Hdrs, method: "GET" | "POST" | "PATCH", path: string, body?: unknown) => {
    const opts = { ...noCookie(h), ...(body !== undefined ? { data: body } : {}) };
    if (method === "GET") return request.get(`${API}${path}`, opts);
    if (method === "POST") return request.post(`${API}${path}`, opts);
    return request.patch(`${API}${path}`, opts);
  };
  const expectStatus = async (
    label: string,
    h: Hdrs,
    method: "GET" | "POST" | "PATCH",
    path: string,
    body: unknown,
    expected: number[],
  ) => {
    const res = await call(h, method, path, body);
    expect(expected, `${label} ${method} ${path}`).toContain(res.status());
    return res;
  };

  // ---- Seed as owner ----
  const mkRoadmap = async (title: string) => {
    const res = await request.post(`${API}/projects/${projectId}/roadmaps`, {
      headers: owner,
      data: { title },
    });
    expect(res.status(), `seed roadmap ${title}`).toBe(201);
    return (await res.json()) as { id: string; version: number };
  };
  const mkItem = async (roadmapId: string, title: string, extra: object = {}) => {
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers: owner,
      data: { roadmapId, title, itemType: "FEATURE", ...extra },
    });
    expect(res.status(), `seed item ${title}`).toBe(201);
    return (await res.json()) as { id: string; version: number };
  };

  const r1 = await mkRoadmap("Matrix Roadmap");
  const alpha = await mkItem(r1.id, "Alpha", {
    startDate: "2026-01-05T00:00:00.000Z",
    endDate: "2026-01-09T00:00:00.000Z",
    estimateValue: 3,
    estimateUnit: "PERSON_DAYS",
  });
  const beta = await mkItem(r1.id, "Beta", {
    startDate: "2026-01-12T00:00:00.000Z",
    endDate: "2026-01-16T00:00:00.000Z",
  });
  const depRes = await request.post(`${API}/roadmap-items/${beta.id}/dependencies`, {
    headers: owner,
    data: { targetId: alpha.id, direction: "DEPENDS_ON" },
  });
  expect(depRes.status()).toBe(201);

  const decisionRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: { type: "DECISION", title: "Matrix decision", payload: { question: "Q?", choice: "A" } },
  });
  expect(decisionRes.status()).toBe(201);
  const decisionId = ((await decisionRes.json()) as { id: string }).id;
  const linkRes = await request.post(`${API}/roadmap-items/${alpha.id}/links`, {
    headers: owner,
    data: { targetId: decisionId, linkType: "RELATES_TO" },
  });
  expect(linkRes.status()).toBe(201);

  const commentRes = await request.post(`${API}/roadmaps/${r1.id}/comments`, {
    headers: owner,
    data: { body: "seed comment", itemId: alpha.id },
  });
  expect(commentRes.status()).toBe(201);
  const seedCommentId = ((await commentRes.json()) as { id: string }).id;

  const planRes = await request.post(`${API}/projects/${projectId}/capacity-plans`, {
    headers: owner,
    data: { name: "Matrix Plan" },
  });
  expect(planRes.status()).toBe(201);
  const planId = ((await planRes.json()) as { id: string }).id;

  const reqRes = await request.post(`${API}/projects/${projectId}/requirements`, {
    headers: owner,
    data: {
      title: "Matrix requirement",
      description: "Customers shall do the matrix thing.",
      criteriaException: true,
    },
  });
  expect(reqRes.status()).toBe(201);
  const reqId = ((await reqRes.json()) as { id: string }).id;

  const detectRes = await request.post(`${API}/roadmaps/${r1.id}/risks/detect`, {
    headers: owner,
    data: {},
  });
  expect(detectRes.status()).toBe(201);
  const risksRes = await request.get(`${API}/roadmaps/${r1.id}/risks`, { headers: owner });
  const risks = (await risksRes.json()) as Array<{ id: string }>;
  expect(risks.length).toBeGreaterThan(0);
  const riskId = risks[0]!.id;

  const shareRes = await request.post(`${API}/roadmaps/${r1.id}/shares`, {
    headers: owner,
    data: { expiresInDays: 7 },
  });
  expect(shareRes.status()).toBe(201);
  const seedShare = (await shareRes.json()) as { id: string; token: string };

  // R2 APPROVED + baseline; R3 DRAFT for approval flow; dedicated mutation targets.
  const r2 = await mkRoadmap("Approved Roadmap");
  await mkItem(r2.id, "R2 Item");
  const t1 = await request.post(`${API}/roadmaps/${r2.id}/lifecycle`, {
    headers: owner,
    data: { action: "IN_REVIEW", expectedVersion: 1 },
  });
  expect(t1.status()).toBe(201);
  const t2 = await request.post(`${API}/roadmaps/${r2.id}/lifecycle`, {
    headers: owner,
    data: { action: "APPROVED", expectedVersion: 2 },
  });
  expect(t2.status()).toBe(201);
  const baselineRes = await request.post(`${API}/roadmaps/${r2.id}/baselines`, {
    headers: owner,
    data: { name: "Matrix Baseline v1" },
  });
  expect(baselineRes.status()).toBe(201);
  const baselineId = ((await baselineRes.json()) as { id: string }).id;

  const r3 = await mkRoadmap("Approval Roadmap");
  const rPatch = await mkRoadmap("Patch Target");
  const rLife = await mkRoadmap("Lifecycle Target");
  const mItem = await mkItem(r1.id, "MatrixItem");
  const mItem2 = await mkItem(r1.id, "MatrixItem2");
  const mItem3 = await mkItem(r1.id, "MatrixItem3");

  // ---- READ matrix: viewer/member 200, outsider 404, anon 401 ----
  const reads: Array<[string, string]> = [
    ["list roadmaps", `/projects/${projectId}/roadmaps`],
    ["get roadmap", `/roadmaps/${r1.id}`],
    ["list items", `/roadmaps/${r1.id}/items`],
    ["hierarchy", `/roadmaps/${r1.id}/hierarchy`],
    ["history", `/roadmaps/${r1.id}/history`],
    ["get item", `/roadmap-items/${alpha.id}`],
    ["item dependencies", `/roadmap-items/${alpha.id}/dependencies`],
    ["item links", `/roadmap-items/${alpha.id}/links`],
    ["link targets", `/projects/${projectId}/roadmap-link-targets`],
    ["templates", `/projects/${projectId}/roadmap-templates`],
    ["saved views", `/projects/${projectId}/roadmap-views`],
    ["capacity plans", `/projects/${projectId}/capacity-plans`],
    ["capacity entries", `/capacity-plans/${planId}/entries`],
    ["capacity workload", `/capacity-plans/${planId}/workload`],
    ["dependency analysis", `/roadmaps/${r1.id}/dependency-analysis`],
    ["ranking", `/roadmaps/${r1.id}/ranking`],
    ["risks", `/roadmaps/${r1.id}/risks`],
    ["scenarios", `/roadmaps/${r1.id}/scenarios`],
    ["baselines", `/roadmaps/${r2.id}/baselines`],
    ["baseline", `/roadmaps/${r2.id}/baselines/${baselineId}`],
    ["baseline diff", `/roadmaps/${r2.id}/baselines/${baselineId}/diff`],
    ["approval requests", `/roadmaps/${r1.id}/approval-requests`],
    ["comments", `/roadmaps/${r1.id}/comments`],
    ["activity", `/roadmaps/${r1.id}/activity`],
    ["shares", `/roadmaps/${r1.id}/shares`],
    ["export", `/roadmaps/${r1.id}/export?format=JSON&audience=ENGINEERING`],
    ["requirement impact", `/requirements/${reqId}/roadmap-impact`],
  ];
  for (const [label, path] of reads) {
    await expectStatus(`${label} viewer`, viewer, "GET", path, undefined, [200]);
    await expectStatus(`${label} member`, member, "GET", path, undefined, [200]);
    await expectStatus(`${label} outsider`, outsider, "GET", path, undefined, [404]);
    await expectStatus(`${label} anon`, anon, "GET", path, undefined, [401]);
  }
  await expectStatus("get roadmap owner", owner, "GET", `/roadmaps/${r1.id}`, undefined, [200]);

  // ---- EPHEMERAL computes: read-gated (viewer allowed) ----
  const ephemeral: Array<[string, string, unknown]> = [
    ["schedule calculate", `/roadmaps/${r1.id}/schedule/calculate`, { startDate: "2026-01-05" }],
    ["scenario simulate", `/roadmaps/${r1.id}/scenarios/simulate`, { assumptions: {} }],
    [
      "prioritize preview",
      `/roadmaps/${r1.id}/prioritize-preview`,
      { method: "RICE", reach: 100, impact: 2, confidence: 0.5, effort: 5 },
    ],
    ["impact preview", `/roadmaps/${r1.id}/impact-preview`, { requirementIds: [reqId] }],
    ["agent read", `/roadmaps/${r1.id}/agent/run`, { tool: "roadmap.read", input: {} }],
    ["agent plan", `/roadmaps/${r1.id}/agent/plan`, { prompt: "Plan the next sprint" }],
    [
      "generate preview",
      `/projects/${projectId}/roadmaps/generate-preview`,
      { prompt: "CRM roadmap" },
    ],
  ];
  for (const [label, path, body] of ephemeral) {
    await expectStatus(`${label} viewer`, viewer, "POST", path, body, [201]);
    await expectStatus(`${label} member`, member, "POST", path, body, [201]);
    await expectStatus(`${label} outsider`, outsider, "POST", path, body, [404]);
    await expectStatus(`${label} anon`, anon, "POST", path, body, [401]);
  }

  // ---- WRITE denials: viewer 403, outsider 404, anon 401 ----
  const writeDenials: Array<[string, "POST" | "PATCH", string, unknown]> = [
    ["create roadmap", "POST", `/projects/${projectId}/roadmaps`, { title: "Matrix New" }],
    ["patch roadmap", "PATCH", `/roadmaps/${rPatch.id}`, { title: "Renamed", expectedVersion: 1 }],
    [
      "create item",
      "POST",
      `/projects/${projectId}/roadmap-items`,
      { roadmapId: r1.id, title: "DeniedItem", itemType: "FEATURE" },
    ],
    ["patch item", "PATCH", `/roadmap-items/${mItem.id}`, { title: "Renamed", expectedVersion: 1 }],
    ["comment", "POST", `/roadmaps/${r1.id}/comments`, { body: "denied comment" }],
    ["comment resolve", "POST", `/roadmaps/${r1.id}/comments/${seedCommentId}/resolve`, {}],
    [
      "bulk update",
      "POST",
      `/roadmaps/${r1.id}/items/bulk-update`,
      {
        updates: [{ itemId: mItem2.id, expectedVersion: 1, fields: { planningStatus: "PLANNED" } }],
      },
    ],
    ["branch", "POST", `/roadmaps/${r1.id}/branches`, { name: "denied-branch" }],
    ["duplicate", "POST", `/roadmaps/${r1.id}/duplicate`, {}],
    [
      "import items",
      "POST",
      `/roadmaps/${r1.id}/items/import`,
      { items: [{ title: "Denied Import", itemType: "FEATURE" }] },
    ],
    ["scenario create", "POST", `/roadmaps/${r1.id}/scenarios`, { name: "Denied Scenario" }],
    ["risk detect", "POST", `/roadmaps/${r1.id}/risks/detect`, {}],
    ["risk patch", "PATCH", `/roadmaps/${r1.id}/risks/${riskId}`, { status: "ACKNOWLEDGED" }],
    [
      "lifecycle transition",
      "POST",
      `/roadmaps/${rLife.id}/lifecycle`,
      { action: "IN_REVIEW", expectedVersion: 1 },
    ],
    ["baseline create", "POST", `/roadmaps/${r2.id}/baselines`, { name: "Denied Baseline" }],
    ["baseline restore", "POST", `/roadmaps/${r2.id}/baselines/${baselineId}/restore`, {}],
    ["approval create", "POST", `/roadmaps/${r3.id}/approval-requests`, { note: "please" }],
    [
      "dependency create",
      "POST",
      `/roadmap-items/${mItem3.id}/dependencies`,
      { targetId: alpha.id, direction: "DEPENDS_ON" },
    ],
    [
      "link create",
      "POST",
      `/roadmap-items/${mItem.id}/links`,
      { targetId: decisionId, linkType: "RELATES_TO" },
    ],
    [
      "prioritize",
      "POST",
      `/roadmap-items/${mItem.id}/prioritize`,
      { method: "RICE", reach: 100, impact: 2, confidence: 0.5, effort: 5 },
    ],
    [
      "capacity plan create",
      "POST",
      `/projects/${projectId}/capacity-plans`,
      { name: "Denied Plan" },
    ],
    [
      "capacity entry create",
      "POST",
      `/capacity-plans/${planId}/entries`,
      { userId: ownerId, periodStart: "2026-01-05", kind: "AVAILABILITY", value: 40 },
    ],
    [
      "saved view create",
      "POST",
      `/projects/${projectId}/roadmap-views`,
      { name: "Denied View", viewType: "GANTT" },
    ],
    [
      "template create",
      "POST",
      `/projects/${projectId}/roadmap-templates`,
      { name: "Denied Tmpl", definition: { items: [{ title: "T", itemType: "FEATURE" }] } },
    ],
    ["share create", "POST", `/roadmaps/${r1.id}/shares`, { expiresInDays: 7 }],
    ["share revoke", "POST", `/roadmaps/${r1.id}/shares/${seedShare.id}/revoke`, {}],
    [
      "agent add_item",
      "POST",
      `/roadmaps/${r1.id}/agent/run`,
      { tool: "roadmap.add_item", input: { title: "Denied Agent Item", itemType: "FEATURE" } },
    ],
  ];
  for (const [label, method, path, body] of writeDenials) {
    await expectStatus(`${label} viewer`, viewer, method, path, body, [403]);
    await expectStatus(`${label} outsider`, outsider, method, path, body, [404]);
    await expectStatus(`${label} anon`, anon, method, path, body, [401]);
  }

  // ---- MEMBER successes (side-effectful cells last) ----
  const memberOk = async (
    label: string,
    method: "POST" | "PATCH",
    path: string,
    body: unknown,
    expected: number[] = [201],
  ) => expectStatus(`member ${label}`, member, method, path, body, expected);

  await memberOk("create roadmap", "POST", `/projects/${projectId}/roadmaps`, {
    title: "Member Roadmap",
  });
  await memberOk(
    "patch roadmap",
    "PATCH",
    `/roadmaps/${rPatch.id}`,
    {
      title: "Renamed By Member",
      expectedVersion: 1,
    },
    [200],
  );
  await memberOk("create item", "POST", `/projects/${projectId}/roadmap-items`, {
    roadmapId: r1.id,
    title: "MemberItem",
    itemType: "FEATURE",
  });
  await memberOk(
    "patch item",
    "PATCH",
    `/roadmap-items/${mItem.id}`,
    {
      title: "MatrixItem Renamed",
      expectedVersion: 1,
    },
    [200],
  );
  const memberComment = await memberOk("comment", "POST", `/roadmaps/${r1.id}/comments`, {
    body: "member comment",
  });
  const memberCommentId = ((await memberComment.json()) as { id: string }).id;
  await memberOk(
    "resolve own comment",
    "POST",
    `/roadmaps/${r1.id}/comments/${memberCommentId}/resolve`,
    {},
  );
  const bulkRes = await memberOk("bulk update", "POST", `/roadmaps/${r1.id}/items/bulk-update`, {
    updates: [{ itemId: mItem2.id, expectedVersion: 1, fields: { planningStatus: "PLANNED" } }],
  });
  expect(((await bulkRes.json()) as { updated: unknown[] }).updated).toHaveLength(1);
  await memberOk("branch", "POST", `/roadmaps/${r1.id}/branches`, { name: "member-branch" });
  await memberOk("duplicate", "POST", `/roadmaps/${r1.id}/duplicate`, {});
  await memberOk("import", "POST", `/roadmaps/${r1.id}/items/import`, {
    items: [{ title: "Imported M", itemType: "FEATURE" }],
  });
  await memberOk("scenario create", "POST", `/roadmaps/${r1.id}/scenarios`, {
    name: "Member Scenario",
  });
  await memberOk("risk detect", "POST", `/roadmaps/${r1.id}/risks/detect`, {});
  await memberOk(
    "risk patch",
    "PATCH",
    `/roadmaps/${r1.id}/risks/${riskId}`,
    { status: "ACKNOWLEDGED" },
    [200],
  );
  await memberOk("lifecycle transition", "POST", `/roadmaps/${rLife.id}/lifecycle`, {
    action: "IN_REVIEW",
    expectedVersion: 1,
  });
  const memberBaseline = await memberOk("baseline create", "POST", `/roadmaps/${r2.id}/baselines`, {
    name: "Member Baseline",
  });
  const memberBaselineId = ((await memberBaseline.json()) as { id: string }).id;
  await memberOk(
    "baseline restore",
    "POST",
    `/roadmaps/${r2.id}/baselines/${memberBaselineId}/restore`,
    {},
  );
  await memberOk("dependency create", "POST", `/roadmap-items/${mItem3.id}/dependencies`, {
    targetId: alpha.id,
    direction: "DEPENDS_ON",
  });
  await memberOk("link create", "POST", `/roadmap-items/${mItem.id}/links`, {
    targetId: decisionId,
    linkType: "RELATES_TO",
  });
  await memberOk("prioritize", "POST", `/roadmap-items/${mItem.id}/prioritize`, {
    method: "RICE",
    reach: 100,
    impact: 2,
    confidence: 0.5,
    effort: 5,
  });
  const memberPlan = await memberOk(
    "capacity plan create",
    "POST",
    `/projects/${projectId}/capacity-plans`,
    {
      name: "Member Plan",
    },
  );
  const memberPlanId = ((await memberPlan.json()) as { id: string }).id;
  await memberOk("capacity entry create", "POST", `/capacity-plans/${memberPlanId}/entries`, {
    userId: memberId,
    periodStart: "2026-01-05",
    kind: "AVAILABILITY",
    value: 40,
  });
  await memberOk("saved view create", "POST", `/projects/${projectId}/roadmap-views`, {
    name: "Member View",
    viewType: "GANTT",
  });
  await memberOk("template create", "POST", `/projects/${projectId}/roadmap-templates`, {
    name: "Member Tmpl",
    definition: { items: [{ title: "T Item", itemType: "FEATURE" }] },
  });
  const memberShare = await memberOk("share create", "POST", `/roadmaps/${r1.id}/shares`, {
    expiresInDays: 7,
  });
  const memberShareBody = (await memberShare.json()) as { id: string; token: string };
  await memberOk("agent add_item", "POST", `/roadmaps/${r1.id}/agent/run`, {
    tool: "roadmap.add_item",
    input: { title: "Agent Matrix Item", itemType: "FEATURE" },
  });

  // Approval flow: owner requests (DRAFT→IN_REVIEW), viewer decide 403, member decide 201.
  const apprRes = await request.post(`${API}/roadmaps/${r3.id}/approval-requests`, {
    headers: owner,
    data: { note: "ready" },
  });
  expect(apprRes.status()).toBe(201);
  const apprId = ((await apprRes.json()) as { id: string }).id;
  await expectStatus(
    "approval decide viewer",
    viewer,
    "POST",
    `/roadmaps/${r3.id}/approval-requests/${apprId}/decide`,
    { decision: "APPROVED" },
    [403],
  );
  await expectStatus(
    "approval decide outsider",
    outsider,
    "POST",
    `/roadmaps/${r3.id}/approval-requests/${apprId}/decide`,
    { decision: "APPROVED" },
    [404],
  );
  await expectStatus(
    "approval decide anon",
    anon,
    "POST",
    `/roadmaps/${r3.id}/approval-requests/${apprId}/decide`,
    { decision: "APPROVED" },
    [401],
  );
  await memberOk(
    "approval decide",
    "POST",
    `/roadmaps/${r3.id}/approval-requests/${apprId}/decide`,
    {
      decision: "APPROVED",
    },
  );

  // ---- Public share: sole unauthenticated exception + reliability ----
  const pubOk = await request.get(`${API}/public/roadmaps/${memberShareBody.token}`);
  expect(pubOk.status(), "public share anon 200").toBe(200);
  const pubGarbage = await request.get(`${API}/public/roadmaps/not-a-real-token`);
  expect(pubGarbage.status()).toBe(404);
  await memberOk(
    "share revoke",
    "POST",
    `/roadmaps/${r1.id}/shares/${memberShareBody.id}/revoke`,
    {},
    [200, 201],
  );
  const pubAfter = await request.get(`${API}/public/roadmaps/${memberShareBody.token}`);
  expect(pubAfter.status()).toBe(404);
  // Revoke is idempotent.
  await memberOk(
    "share revoke again",
    "POST",
    `/roadmaps/${r1.id}/shares/${memberShareBody.id}/revoke`,
    {},
    [200, 201],
  );

  // Stale-version PATCH is a 409, not a silent overwrite (reliability).
  const stale = await request.patch(`${API}/roadmap-items/${beta.id}`, {
    headers: owner,
    data: { title: "Stale Write", expectedVersion: 99 },
  });
  expect(stale.status(), "stale patch 409").toBe(409);
});

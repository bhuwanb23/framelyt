import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.9.18 (Wave L) — versioning & approval: payload lifecycle
 * transitions (invalid → 400), approval requests with a decide flow
 * (requester cannot self-decide; APPROVED drives IN_REVIEW→APPROVED),
 * immutable named baselines (APPROVED/ACTIVE only, supersede on new
 * capture, no update route), field-level baseline diff, and
 * copy-forward restore creating new revisions (baseline untouched).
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

async function signupViaApi(name: string, email: string): Promise<{ Cookie: string }> {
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

test("roadmap versioning: lifecycle transitions, approval decide flow, immutable baselines, diff + restore", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-l-${stamp}@example.com`;
  const wsName = `RmL WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap L User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  const submit = page.getByRole("button", { name: "Create account", exact: true });
  await expect(submit).toBeVisible({ timeout: 15_000 });
  await submit.click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Versioned Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Versioned Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const wsList = (await (
    await request.get(`${API}/workspaces`, { headers: owner })
  ).json()) as Array<{
    id: string;
    name: string;
  }>;
  const workspaceId = wsList.find((w) => w.name === wsName)!.id;
  const member2Email = `rm-l-member-${stamp}@example.com`;
  const member2 = await signupViaApi("Roadmap L Member", member2Email);
  const addRes = await request.post(`${API}/workspaces/${workspaceId}/members`, {
    headers: owner,
    data: { email: member2Email, role: "member" },
  });
  expect(addRes.status(), "add member2").toBe(201);

  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers: owner,
    data: { title: "Versioned Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const created = (await roadmapRes.json()) as { id: string; lifecycleStatus: string };
  const roadmapId = created.id;
  expect(created.lifecycleStatus).toBe("DRAFT");

  async function freshRoadmap() {
    const list = (await (
      await request.get(`${API}/projects/${projectId}/roadmaps`, { headers: owner })
    ).json()) as Array<{ id: string; version: number; lifecycleStatus: string }>;
    return list.find((r) => r.id === roadmapId)!;
  }
  const transition = (action: string, expectedVersion: number) =>
    request.post(`${API}/roadmaps/${roadmapId}/lifecycle`, {
      headers: owner,
      data: { action, expectedVersion },
    });

  async function makeItem(title: string, data: Record<string, unknown> = {}) {
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers: owner,
      data: { roadmapId, title, itemType: "FEATURE", ...data },
    });
    expect(res.status(), title).toBe(201);
    return (await res.json()) as { id: string; version: number };
  }
  const alpha = await makeItem("Alpha", { estimateValue: 2, estimateUnit: "PERSON_DAYS" });
  const beta = await makeItem("Beta", { estimateValue: 1, estimateUnit: "PERSON_DAYS" });
  const depRes = await request.post(`${API}/roadmap-items/${beta.id}/dependencies`, {
    headers: owner,
    data: { targetId: alpha.id, direction: "DEPENDS_ON" },
  });
  expect(depRes.status()).toBe(201);

  // Invalid transition + baseline too early.
  expect((await transition("APPROVED", (await freshRoadmap()).version)).status()).toBe(400);
  const earlyBaseline = await request.post(`${API}/roadmaps/${roadmapId}/baselines`, {
    headers: owner,
    data: { name: "Too early" },
  });
  expect(earlyBaseline.status(), "baseline from DRAFT").toBe(409);

  // DRAFT -> IN_REVIEW, then approval request by owner.
  const inReview = await transition("IN_REVIEW", (await freshRoadmap()).version);
  expect(inReview.status()).toBe(201);
  expect(((await inReview.json()) as { lifecycleStatus: string }).lifecycleStatus).toBe(
    "IN_REVIEW",
  );

  const reqRes = await request.post(`${API}/roadmaps/${roadmapId}/approval-requests`, {
    headers: owner,
    data: { note: "please review" },
  });
  expect(reqRes.status()).toBe(201);
  const approvalReq = (await reqRes.json()) as { id: string; status: string };
  expect(approvalReq.status).toBe("PENDING");

  // Requester cannot self-decide.
  const selfDecide = await request.post(
    `${API}/roadmaps/${roadmapId}/approval-requests/${approvalReq.id}/decide`,
    { headers: owner, data: { decision: "APPROVED" } },
  );
  expect(selfDecide.status(), "self-decide blocked").toBe(400);

  // Member2 approves -> roadmap APPROVED.
  const decideRes = await request.post(
    `${API}/roadmaps/${roadmapId}/approval-requests/${approvalReq.id}/decide`,
    { headers: member2, data: { decision: "APPROVED", note: "looks good" } },
  );
  expect(decideRes.status()).toBe(201);
  expect(((await decideRes.json()) as { status: string }).status).toBe("APPROVED");
  expect((await freshRoadmap()).lifecycleStatus).toBe("APPROVED");

  // Second decide -> 409.
  const reDecide = await request.post(
    `${API}/roadmaps/${roadmapId}/approval-requests/${approvalReq.id}/decide`,
    { headers: member2, data: { decision: "REJECTED" } },
  );
  expect(reDecide.status()).toBe(409);

  // APPROVED -> ACTIVE, capture baseline v1.
  const active = await transition("ACTIVE", (await freshRoadmap()).version);
  expect(active.status()).toBe(201);
  const baseRes = await request.post(`${API}/roadmaps/${roadmapId}/baselines`, {
    headers: owner,
    data: { name: "MVP Roadmap Baseline v1.0" },
  });
  expect(baseRes.status()).toBe(201);
  const baseline1 = (await baseRes.json()) as { id: string; status: string; itemCount: number };
  expect(baseline1.status).toBe("ACTIVE");
  expect(baseline1.itemCount).toBe(2);

  // Mutate: rename Alpha, add Gamma.
  const patchRes = await request.patch(`${API}/roadmap-items/${alpha.id}`, {
    headers: owner,
    data: { title: "Alpha revised", expectedVersion: alpha.version },
  });
  expect(patchRes.status()).toBe(200);
  const gamma = await makeItem("Gamma");
  const alphaVersionAfterPatch = ((await patchRes.json()) as { version: number }).version;

  // Diff: Alpha changed (title), Gamma added, nothing removed.
  const diffRes = await request.get(`${API}/roadmaps/${roadmapId}/baselines/${baseline1.id}/diff`, {
    headers: owner,
  });
  expect(diffRes.status()).toBe(200);
  const diff = (await diffRes.json()) as {
    added: Array<{ itemId: string }>;
    removed: Array<{ itemId: string }>;
    changed: Array<{ itemId: string; fields: Record<string, { from: unknown; to: unknown }> }>;
  };
  expect(diff.added.map((a) => a.itemId)).toContain(gamma.id);
  expect(diff.removed).toEqual([]);
  expect(diff.changed).toEqual([
    expect.objectContaining({
      itemId: alpha.id,
      fields: expect.objectContaining({ title: { from: "Alpha", to: "Alpha revised" } }),
    }),
  ]);

  // Baseline immutable: count unchanged, PATCH route does not exist.
  const getBase = await request.get(`${API}/roadmaps/${roadmapId}/baselines/${baseline1.id}`, {
    headers: owner,
  });
  expect(((await getBase.json()) as { itemCount: number }).itemCount).toBe(2);
  const patchBase = await request.patch(`${API}/roadmaps/${roadmapId}/baselines/${baseline1.id}`, {
    headers: owner,
    data: { name: "Hacked" },
  });
  expect(patchBase.status()).toBe(404);

  // Restore: Alpha title back, Gamma cancelled, versions grew (new revisions).
  const restoreRes = await request.post(
    `${API}/roadmaps/${roadmapId}/baselines/${baseline1.id}/restore`,
    { headers: owner, data: {} },
  );
  expect(restoreRes.status()).toBe(201);
  const restored = (await restoreRes.json()) as {
    updatedItems: number;
    createdItems: number;
    cancelledItems: number;
  };
  expect(restored.updatedItems).toBe(2);
  expect(restored.cancelledItems).toBe(1);
  const alphaNow = (await (
    await request.get(`${API}/roadmap-items/${alpha.id}`, { headers: owner })
  ).json()) as { title: string; version: number };
  expect(alphaNow.title).toBe("Alpha");
  expect(alphaNow.version).toBeGreaterThan(alphaVersionAfterPatch);
  const gammaNow = (await (
    await request.get(`${API}/roadmap-items/${gamma.id}`, { headers: owner })
  ).json()) as { planningStatus: string };
  expect(gammaNow.planningStatus).toBe("CANCELLED");

  // Diff after restore is clean.
  const diff2 = (await (
    await request.get(`${API}/roadmaps/${roadmapId}/baselines/${baseline1.id}/diff`, {
      headers: owner,
    })
  ).json()) as { added: unknown[]; removed: unknown[]; changed: unknown[] };
  expect(diff2.added).toEqual([]);
  expect(diff2.changed).toEqual([]);

  // Rename Beta, capture baseline v1.1 -> v1 superseded.
  const betaNow = (await (
    await request.get(`${API}/roadmap-items/${beta.id}`, { headers: owner })
  ).json()) as { version: number };
  const betaPatch = await request.patch(`${API}/roadmap-items/${beta.id}`, {
    headers: owner,
    data: { title: "Beta v2", expectedVersion: betaNow.version },
  });
  expect(betaPatch.status()).toBe(200);
  const base2Res = await request.post(`${API}/roadmaps/${roadmapId}/baselines`, {
    headers: owner,
    data: { name: "MVP Roadmap Baseline v1.1" },
  });
  expect(base2Res.status()).toBe(201);
  const listRes = await request.get(`${API}/roadmaps/${roadmapId}/baselines`, { headers: owner });
  const baselines = (await listRes.json()) as Array<{ id: string; name: string; status: string }>;
  expect(baselines.find((b) => b.id === baseline1.id)?.status).toBe("SUPERSEDED");
  expect(baselines.find((b) => b.name === "MVP Roadmap Baseline v1.1")?.status).toBe("ACTIVE");

  // Invalid backward transition.
  expect((await transition("DRAFT", (await freshRoadmap()).version)).status()).toBe(400);

  // UI: lifecycle panel shows status + baselines.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 15_000 });
  await explorer
    .getByRole("button", { name: "Versioned Roadmap", exact: true })
    .click({ timeout: 20_000 });

  const panel = page.getByLabel("Roadmap lifecycle", { exact: true });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await expect(panel).toContainText(/ACTIVE/, { timeout: 15_000 });
  await expect(panel).toContainText("MVP Roadmap Baseline v1.0", { timeout: 20_000 });
  await expect(panel).toContainText("SUPERSEDED", { timeout: 15_000 });
});

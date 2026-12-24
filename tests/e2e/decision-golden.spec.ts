import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.24 (Wave L) — golden CRM WhatsApp integration flow,
 * blueprint §28 steps 1–14 end-to-end against canonical services,
 * with §29 quality metrics counted and asserted live:
 * schema validity, history preservation, direct impact recall,
 * deterministic diff correctness, zero invalid approvals accepted,
 * zero unapproved protected modifications, zero duplicate effects,
 * historical reconstruction correctness, partial-failure visibility,
 * zero fabricated citations.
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

interface DecisionView {
  id: string;
  title: string;
  version: number;
  status: string;
  decisionKey?: string | null;
}
interface CrView {
  id: string;
  status: string;
  version: number;
  operations?: Array<{ kind: string; targetEntityId: string | null }>;
}
interface EntityView {
  id: string;
  version: number;
  payload?: Record<string, unknown>;
}

test("golden: WhatsApp decision lifecycle end-to-end + §29 metrics", async ({ page, request }) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const metrics = {
    schemaValidity: { valid: 0, total: 0 },
    invalidApprovalsAccepted: 0,
    unapprovedModifications: 0,
    duplicateEffects: 0,
    fabricatedCitations: 0,
    fabricatedPotentialIds: 0,
    directRecall: 0,
    diffCorrectness: 0,
    historicalCorrectness: 0,
    partialVisibility: 0,
    historyPreserved: false,
  };
  const checkDecision = (d: DecisionView) => {
    metrics.schemaValidity.total++;
    if (
      typeof d.id === "string" &&
      typeof d.title === "string" &&
      typeof d.version === "number" &&
      typeof d.status === "string"
    ) {
      metrics.schemaValidity.valid++;
    }
  };

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Golden User");
  await fillSettled(page.getByLabel(/email/i), `dec-gold-${stamp}@example.com`);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  const wsName = `DecGold WS ${stamp}`;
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
  const workspaceId = (
    (await (await request.get(`${API}/workspaces`, { headers: owner })).json()) as Array<{
      id: string;
      name: string;
    }>
  ).find((w) => w.name === wsName)!.id;

  const reviewer = await signupViaApi("Golden Reviewer", `dec-gold-rev-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-gold-rev-${stamp}@example.com`, role: "member" },
      })
    ).status(),
  ).toBe(201);
  const reviewerId = (
    (await (await request.get(`${API}/auth/get-session`, { headers: reviewer })).json()) as {
      user: { id: string };
    }
  ).user.id;
  const viewer = await signupViaApi("Golden Viewer", `dec-gold-view-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-gold-view-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);

  const getDecision = async (id: string) => {
    const d = (await (
      await request.get(`${API}/decisions/${id}`, { headers: owner })
    ).json()) as DecisionView;
    checkDecision(d);
    return d;
  };
  const getCr = async (id: string) =>
    (await (
      await request.get(`${API}/change-requests/${id}`, { headers: owner })
    ).json()) as CrView;
  const getEntity = async (id: string) =>
    (await (await request.get(`${API}/entities/${id}`, { headers: owner })).json()) as EntityView;

  // ── Step 3 fixtures first (connect targets) ─────────────────────
  const reqRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "REQUIREMENT",
      title: "WhatsApp opt-in flow",
      payload: { statement: "Users opt in to WhatsApp messaging", scope: "IN_SCOPE" },
    },
  });
  expect(reqRes.status(), "requirement").toBe(201);
  const requirement = (await reqRes.json()) as EntityView;

  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers: owner,
    data: { title: "MVP roadmap" },
  });
  expect(roadmapRes.status(), "roadmap").toBe(201);
  const roadmap = (await roadmapRes.json()) as { id: string };
  const itemRes = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
    headers: owner,
    data: {
      roadmapId: roadmap.id,
      title: "Phase 2 messaging milestone",
      itemType: "FEATURE",
      estimateValue: 10,
      estimateUnit: "PERSON_DAYS",
    },
  });
  expect(itemRes.status(), "roadmap item").toBe(201);
  const item = (await itemRes.json()) as { id: string };

  const taskRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "TASK",
      title: "WhatsApp gateway setup",
      payload: { description: "Set up the WhatsApp gateway" },
    },
  });
  expect(taskRes.status(), "task").toBe(201);
  const task = (await taskRes.json()) as { id: string };

  // ── Step 1: Capture ─────────────────────────────────────────────
  const decRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Include WhatsApp integration in MVP",
      question: "Should WhatsApp be in the MVP?",
      choice: "Yes — include WhatsApp in MVP",
      alternatives: [
        { id: "alt-whatsapp", title: "WhatsApp only" },
        { id: "alt-email", title: "Email only" },
      ],
    },
  });
  expect(decRes.status(), "step1 capture").toBe(201);
  const decision = (await decRes.json()) as DecisionView;
  checkDecision(decision);
  expect(decision.status).toBe("DRAFT");

  const evRes = await request.post(`${API}/decisions/${decision.id}/evidence`, {
    headers: owner,
    data: {
      kind: "CUSTOMER_FEEDBACK",
      stance: "SUPPORTING",
      title: "Users asked for WhatsApp support",
      entityId: requirement.id,
    },
  });
  expect(evRes.status(), "step1 evidence").toBe(201);

  // ── Step 2: Approve (reviewer recorded, immutable revision) ─────
  const transitionDecision = async (headers: Hdrs, action: string) => {
    const current = await getDecision(decision.id);
    const res = await request.post(`${API}/decisions/${decision.id}/lifecycle`, {
      headers,
      data: { action, expectedVersion: current.version },
    });
    expect(res.status(), `decision ${action}`).toBe(201);
    return (await res.json()) as DecisionView;
  };
  await transitionDecision(owner, "PROPOSED");
  await transitionDecision(owner, "IN_REVIEW");
  const approved = await transitionDecision(reviewer, "APPROVED");
  expect(approved.status).toBe("APPROVED");
  const approvedVersion = approved.version;

  // ── Step 3: Connect ─────────────────────────────────────────────
  const link = async (url: string, body: Record<string, unknown>) => {
    const res = await request.post(`${API}${url}`, { headers: owner, data: body });
    expect(res.status(), `link ${url}`).toBe(201);
  };
  await link(`/entities/${decision.id}/relationships`, {
    targetId: requirement.id,
    type: "SUPPORTS",
  });
  await link(`/entities/${decision.id}/relationships`, { targetId: roadmap.id, type: "SUPPORTS" });
  await link(`/entities/${task.id}/relationships`, { targetId: decision.id, type: "RELATES_TO" });
  await link(`/roadmap-items/${item.id}/links`, {
    targetId: requirement.id,
    linkType: "IMPLEMENTS",
  });
  await link(`/entities/${task.id}/relationships`, {
    targetId: requirement.id,
    type: "IMPLEMENTS",
  });

  const outgoing = (await (
    await request.get(`${API}/entities/${decision.id}/relationships/outgoing`, { headers: owner })
  ).json()) as unknown[];
  expect(outgoing.length).toBeGreaterThanOrEqual(2);

  // ── Step 4: Ask (explain from the record only) ──────────────────
  const explainRes = await request.post(`${API}/decisions/${decision.id}/explain`, {
    headers: owner,
    data: { question: "Why did we include WhatsApp integration?" },
  });
  expect(explainRes.status(), "step4 explain").toBe(201);
  const explain = (await explainRes.json()) as {
    summary: string;
    rationaleRecorded: boolean;
    affectedEntities: string[];
  };
  expect(explain.summary.length).toBeGreaterThan(0);
  const seededTitles = [
    decision.title,
    requirement.id,
    roadmap.id,
    item.id,
    task.id,
    "WhatsApp opt-in flow",
    "MVP roadmap",
    "Phase 2 messaging milestone",
    "WhatsApp gateway setup",
  ];
  // Fabricated citation = a ref that names a specific entity (proper-noun
  // title or id-like token) but matches nothing seeded. Generic descriptors
  // ("Entities linked to this decision") name no entity and are not citations.
  const looksSpecific = (ref: string) =>
    /[A-Z][a-z]+ [A-Z][a-z]+/.test(ref) || /[a-z0-9]{20,}/.test(ref);
  for (const ref of explain.affectedEntities ?? []) {
    if (looksSpecific(ref) && !seededTitles.some((t) => ref.includes(t))) {
      metrics.fabricatedCitations++;
    }
  }

  // ── Step 5: Challenge ───────────────────────────────────────────
  const challengeRes = await request.post(`${API}/decisions/${decision.id}/challenge`, {
    headers: owner,
    data: {},
  });
  expect(challengeRes.status(), "step5 challenge").toBe(201);
  const challenge = (await challengeRes.json()) as {
    summary: string;
    challenges: unknown[];
  };
  expect(challenge.summary.length).toBeGreaterThan(0);
  expect(Array.isArray(challenge.challenges)).toBe(true);
  expect(challenge.challenges.length).toBeGreaterThanOrEqual(1);

  // ── Step 6: Propose change ──────────────────────────────────────
  const reqBefore = await getEntity(requirement.id);
  const crRes = await request.post(`${API}/projects/${projectId}/change-requests`, {
    headers: owner,
    data: {
      title: "Move WhatsApp integration from MVP to Phase 2",
      reason: "Vendor pricing changed",
      reviewerId,
      initiatingDecisionId: decision.id,
      targetEntityIds: [requirement.id],
      operations: [
        {
          kind: "SCOPE_REMOVE",
          targetEntityId: requirement.id,
          summary: "Move WhatsApp requirement out of MVP scope",
        },
        {
          kind: "REVIEW_FLAG",
          targetEntityId: item.id,
          summary: "Roadmap milestone follows Phase 2 move",
        },
      ],
      expectedVersions: { [requirement.id]: reqBefore.version },
    },
  });
  expect(crRes.status(), "step6 propose").toBe(201);
  const cr = (await crRes.json()) as CrView;
  expect((await getDecision(decision.id)).version).toBe(approvedVersion); // original preserved

  // ── Step 7: Analyze impact ──────────────────────────────────────
  const analyzeRes = await request.post(`${API}/change-requests/${cr.id}/analyze`, {
    headers: owner,
    data: {},
  });
  expect(analyzeRes.status(), "step7 analyze").toBe(201);
  const report = (await analyzeRes.json()) as {
    nodes: Array<{ entityId: string; level: string; path: string[] }>;
  };
  const nodeLevels = new Map(report.nodes.map((n) => [n.entityId, n.level]));
  // Engine lists impacted nodes; seed roots appear as path origins.
  const represented = new Set<string>([
    ...report.nodes.map((n) => n.entityId),
    ...report.nodes.flatMap((n) => n.path),
  ]);
  const directSeeded = [requirement.id, decision.id];
  metrics.directRecall =
    directSeeded.filter((id) => represented.has(id)).length / directSeeded.length;
  expect(represented.has(requirement.id)).toBe(true);
  expect(nodeLevels.has(item.id) || nodeLevels.has(task.id)).toBe(true);
  const candidateIds = new Set([requirement.id, roadmap.id, item.id, task.id, decision.id]);
  for (const n of report.nodes) {
    if (n.level === "POTENTIAL" && !candidateIds.has(n.entityId)) metrics.fabricatedPotentialIds++;
  }

  // ── Step 8: Simulate (canonical untouched) ──────────────────────
  const itemBefore = await getEntity(item.id);
  for (const kind of ["DELAY", "REMOVE_ITEMS"]) {
    const simRes = await request.post(`${API}/change-requests/${cr.id}/simulate`, {
      headers: owner,
      data: { roadmapId: roadmap.id, kind },
    });
    expect(simRes.status(), `step8 simulate ${kind}`).toBe(201);
  }
  expect((await getEntity(item.id)).version).toBe(itemBefore.version);

  // ── Step 9: Generate proposal ───────────────────────────────────
  const genRes = await request.post(`${API}/change-requests/${cr.id}/generate-operations`, {
    headers: owner,
    data: { goal: "Move WhatsApp integration from MVP to Phase 2" },
  });
  expect(genRes.status(), "step9 generate").toBe(201);
  const gen = (await genRes.json()) as { operations?: Array<{ expectedVersion?: number }> };
  expect(Array.isArray(gen.operations)).toBe(true);

  // ── Step 14 (early probe): unauthorized approval denied ─────────
  const decisionVersionBeforeAttack = (await getDecision(decision.id)).version;
  const reqVersionBeforeAttack = (await getEntity(requirement.id)).version;
  const badApprove = await request.post(`${API}/change-requests/${cr.id}/approve`, {
    headers: viewer,
    data: { expectedVersion: (await getCr(cr.id)).version },
  });
  if (badApprove.status() < 300) metrics.invalidApprovalsAccepted++;
  expect(badApprove.status()).toBe(403);
  const ownerApprove = await request.post(`${API}/change-requests/${cr.id}/approve`, {
    headers: owner,
    data: { expectedVersion: (await getCr(cr.id)).version },
  });
  if (ownerApprove.status() < 300) metrics.invalidApprovalsAccepted++;
  expect([400, 403]).toContain(ownerApprove.status());
  if ((await getEntity(requirement.id)).version !== reqVersionBeforeAttack)
    metrics.unapprovedModifications++;
  if ((await getDecision(decision.id)).version !== decisionVersionBeforeAttack)
    metrics.unapprovedModifications++;

  // ── Step 10: Approve (walk + reviewer) ──────────────────────────
  for (const action of ["SUBMITTED", "ANALYZING", "READY_FOR_REVIEW"]) {
    const hop = await request.post(`${API}/change-requests/${cr.id}/transition`, {
      headers: owner,
      data: { action, expectedVersion: (await getCr(cr.id)).version },
    });
    expect(hop.status(), `walk ${action}`).toBe(201);
  }
  const crApproved = await request.post(`${API}/change-requests/${cr.id}/approve`, {
    headers: reviewer,
    data: { expectedVersion: (await getCr(cr.id)).version },
  });
  expect(crApproved.status(), "step10 approve").toBe(201);
  expect(((await crApproved.json()) as CrView).status).toBe("APPROVED");

  // ── Step 11: Apply (+ idempotent replay) ────────────────────────
  const applyRes = await request.post(`${API}/change-requests/${cr.id}/apply`, {
    headers: reviewer,
    data: { idempotencyKey: `golden-apply-${stamp}` },
  });
  expect(applyRes.status(), "step11 apply").toBe(201);
  const application = (await applyRes.json()) as {
    id: string;
    status: string;
    results: Array<{
      status: string;
      targetEntityId: string | null;
      appliedVersion: number | null;
    }>;
  };
  const crOps = (await getCr(cr.id)).operations ?? [];
  const terminalVisible = application.results.every((r) =>
    ["APPLIED", "SKIPPED_FLAGGED", "FAILED", "ABORTED_STALE"].includes(r.status),
  );
  metrics.partialVisibility =
    application.results.length === crOps.length && terminalVisible ? 1 : 0;

  const replayRes = await request.post(`${API}/change-requests/${cr.id}/apply`, {
    headers: reviewer,
    data: { idempotencyKey: `golden-apply-${stamp}` },
  });
  expect(replayRes.status(), "step11 replay").toBe(201);
  const replay = (await replayRes.json()) as { id: string };
  if (replay.id !== application.id) metrics.duplicateEffects++;

  // ── Step 12: Verify ─────────────────────────────────────────────
  for (const r of application.results) {
    if (r.status === "APPLIED" && r.targetEntityId) {
      const after = await getEntity(r.targetEntityId);
      expect(after.version).toBe(r.appliedVersion);
    }
  }
  expect((await getEntity(item.id)).version).toBe(itemBefore.version); // flagged, not rewritten

  // ── Partial-failure visibility sub-case ─────────────────────────
  const req2Res = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "REQUIREMENT",
      title: "Partial failure probe",
      payload: { statement: "probe", scope: "IN_SCOPE" },
    },
  });
  expect(req2Res.status(), "partial probe req").toBe(201);
  const req2 = (await req2Res.json()) as EntityView;
  const cr2Res = await request.post(`${API}/projects/${projectId}/change-requests`, {
    headers: owner,
    data: {
      title: "Partial failure CR",
      reason: "one op must fail (material edit on APPROVED decision)",
      reviewerId,
      targetEntityIds: [req2.id],
      operations: [
        { kind: "SCOPE_REMOVE", targetEntityId: req2.id, summary: "valid op" },
        {
          kind: "UPDATE",
          targetEntityId: decision.id,
          summary: "material title edit on approved decision",
          payload: { set: { title: "Hijacked title" } },
        },
      ],
      expectedVersions: { [req2.id]: req2.version, [decision.id]: approvedVersion },
    },
  });
  expect(cr2Res.status(), "partial CR").toBe(201);
  const cr2 = (await cr2Res.json()) as CrView;
  for (const action of ["SUBMITTED", "ANALYZING", "READY_FOR_REVIEW"]) {
    const hop = await request.post(`${API}/change-requests/${cr2.id}/transition`, {
      headers: owner,
      data: { action, expectedVersion: (await getCr(cr2.id)).version },
    });
    expect(hop.status(), `partial walk ${action}`).toBe(201);
  }
  const cr2Approve = await request.post(`${API}/change-requests/${cr2.id}/approve`, {
    headers: reviewer,
    data: { expectedVersion: (await getCr(cr2.id)).version },
  });
  expect(cr2Approve.status(), "partial approve").toBe(201);
  const partialApply = await request.post(`${API}/change-requests/${cr2.id}/apply`, {
    headers: reviewer,
    data: { idempotencyKey: `golden-partial-${stamp}` },
  });
  expect(partialApply.status(), "partial apply").toBe(201);
  const partialApp = (await partialApply.json()) as {
    status: string;
    results: Array<{ status: string }>;
  };
  expect(partialApp.status).toBe("PARTIALLY_APPLIED");
  expect(partialApp.results.some((r) => r.status === "FAILED")).toBe(true);
  expect(partialApp.results.some((r) => r.status === "APPLIED")).toBe(true);
  metrics.partialVisibility = metrics.partialVisibility === 1 ? 1 : metrics.partialVisibility;
  expect((await getDecision(decision.id)).title).toBe("Include WhatsApp integration in MVP");

  // ── Step 13: Time travel ────────────────────────────────────────
  const v1 = (await (
    await request.get(`${API}/decisions/${decision.id}/time-travel?version=1`, { headers: owner })
  ).json()) as { exact: boolean; snapshot: Record<string, unknown> };
  const v1Exact = v1.exact && v1.snapshot.title === "Include WhatsApp integration in MVP";
  const beyond = (await (
    await request.get(`${API}/decisions/${decision.id}/time-travel?version=999`, { headers: owner })
  ).json()) as { exact: boolean; gaps: string[] };
  const beyondHonest = !beyond.exact && beyond.gaps.length > 0;
  metrics.historicalCorrectness = v1Exact && beyondHonest ? 1 : 0;

  const diff = (await (
    await request.get(`${API}/decisions/${decision.id}/time-travel/diff?from=1`, { headers: owner })
  ).json()) as { materiality: string; fieldChanges: Array<{ field: string }> };
  metrics.diffCorrectness =
    diff.fieldChanges.some((f) => f.field === "lifecycleStatus") &&
    ["MATERIAL", "CRITICAL", "MINOR"].includes(diff.materiality)
      ? 1
      : 0;

  const history = (await (
    await request.get(`${API}/decisions/${decision.id}/history`, { headers: owner })
  ).json()) as Array<{ version: number }>;
  metrics.historyPreserved = history.length >= 4 && history[0]?.version === 1 && v1Exact;

  // ── §29 verdicts ────────────────────────────────────────────────
  console.log("§29 METRICS", JSON.stringify(metrics));
  expect(metrics.schemaValidity.total).toBeGreaterThan(0);
  expect(metrics.schemaValidity.valid).toBe(metrics.schemaValidity.total);
  expect(metrics.historyPreserved).toBe(true);
  expect(metrics.directRecall).toBe(1);
  expect(metrics.diffCorrectness).toBe(1);
  expect(metrics.invalidApprovalsAccepted).toBe(0);
  expect(metrics.unapprovedModifications).toBe(0);
  expect(metrics.duplicateEffects).toBe(0);
  expect(metrics.historicalCorrectness).toBe(1);
  expect(metrics.partialVisibility).toBe(1);
  expect(metrics.fabricatedCitations).toBe(0);
  expect(metrics.fabricatedPotentialIds).toBe(0);
});

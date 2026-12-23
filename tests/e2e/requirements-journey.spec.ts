import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave H (3.8.22) — the blueprint §26 twelve-step healthcare
 * scenario, end to end on the fake provider: import brief → generate →
 * organize → analyze (ambiguity + seeded dup/conflict) → link evidence →
 * prioritize (scope warning fires) → approve + baseline v1.0 → change
 * cancellation → impact review (no silent writes) → engineering handoff →
 * copy-forward restore → unauthorized-access denial. Surfaces already
 * proven per-wave are exercised here in composition (API where the
 * per-wave specs own the deep UI coverage; UI for baseline + handoff).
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

async function fillTyped(locator: ReturnType<Page["getByLabel"]>, value: string): Promise<void> {
  await locator.click({ timeout: 20_000 });
  await locator.press("Control+A");
  await locator.pressSequentially(value, { timeout: 20_000 });
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
}

const API = "http://localhost:4000/api/v1";

type Req = {
  id: string;
  key: string;
  title: string;
  description: string;
  version: number;
  lifecycle: string;
  scope: string;
  parentId: string | null;
  acceptanceCriteria: unknown[];
};

test("requirements journey: healthcare appointment platform (12 steps)", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `req-j-${stamp}@example.com`;
  const wsName = `ReqJ WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Req J User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Healthcare Journey");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Healthcare Journey").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const getReq = async (id: string): Promise<Req> =>
    (await (await request.get(`${API}/requirements/${id}`, { headers })).json()) as Req;
  const createReq = async (body: Record<string, unknown>): Promise<Req> => {
    const r = await request.post(`${API}/projects/${projectId}/requirements`, {
      headers,
      data: body,
    });
    expect(r.status(), JSON.stringify(body)).toBe(201);
    return (await r.json()) as Req;
  };
  const patchReq = async (id: string, data: Record<string, unknown>): Promise<Req> => {
    const cur = await getReq(id);
    const r = await request.patch(`${API}/requirements/${id}`, {
      headers,
      data: { ...data, expectedVersion: cur.version },
    });
    expect(r.status(), JSON.stringify(data)).toBe(200);
    return (await r.json()) as Req;
  };

  // ---- Step 1: Import an approved product brief (extract -> confirm).
  const briefText =
    "Clinic patients need to book appointments without phoning reception. " +
    "The platform must show available slots per clinician and confirm bookings instantly. " +
    "Patients must be able to cancel future appointments themselves.";
  const extractRes = await request.post(
    `${API}/projects/${projectId}/requirements/extract-preview`,
    {
      headers,
      data: { sourceKind: "NOTES", text: briefText },
    },
  );
  expect(extractRes.status()).toBe(201);
  const extracted = (await extractRes.json()) as {
    candidates: Array<{ title: string; statement?: string; description?: string }>;
  };
  expect(extracted.candidates.length).toBeGreaterThan(0);
  const firstCandidate = extracted.candidates[0]!;
  const bulk1 = await request.post(`${API}/projects/${projectId}/requirements/bulk`, {
    headers,
    data: {
      requirements: [
        {
          title: firstCandidate.title,
          description: firstCandidate.statement ?? firstCandidate.description ?? briefText,
          reqType: "FUNCTIONAL",
          sourceLocation: "Product brief: Appointment Platform",
          sourceExcerpt: "Patients must be able to cancel future appointments themselves.",
        },
      ],
    },
  });
  expect(bulk1.status()).toBe(201);
  const imported = ((await bulk1.json()) as { created: Req[] }).created[0]!;
  const importedEvidence = await request.get(`${API}/requirements/${imported.id}/evidence`, {
    headers,
  });
  expect(
    ((await importedEvidence.json()) as Array<{ sourceLocation: string }>).some((e) =>
      e.sourceLocation.includes("Product brief"),
    ),
  ).toBe(true); // source preserved

  // ---- Step 2: Generate MVP booking requirements (structured + criteria).
  const genRes = await request.post(`${API}/projects/${projectId}/requirements/generate-preview`, {
    headers,
    data: { mode: "FEATURE_TEXT", focus: "appointment booking for clinic patients" },
  });
  expect(genRes.status()).toBe(201);
  const generated = (await genRes.json()) as {
    requirements: Array<{
      title: string;
      description: string;
      reqType?: string;
      acceptanceCriteria?: Array<{ format: string; text: string }>;
    }>;
  };
  expect(generated.requirements.length).toBeGreaterThan(0);
  const genBulk = await request.post(`${API}/projects/${projectId}/requirements/bulk`, {
    headers,
    data: {
      requirements: generated.requirements.slice(0, 3).map((g) => ({
        title: g.title,
        description: g.description,
        reqType: g.reqType ?? "FUNCTIONAL",
        acceptanceCriteria: g.acceptanceCriteria,
      })),
    },
  });
  expect(genBulk.status()).toBe(201);
  const genCreated = ((await genBulk.json()) as { created: Req[] }).created;
  expect(genCreated.length).toBeGreaterThan(0);
  const booking = genCreated[0]!;

  // Deterministic cancellation fixtures for steps 8-11.
  const cancel = await createReq({
    title: "Patient cancels an appointment",
    description:
      "The system shall let a patient cancel a future appointment without phoning reception.",
    reqType: "FUNCTIONAL",
  });
  const notify = await createReq({
    title: "Clinic notifies patient of cancellation",
    description:
      "The system shall email the patient and the clinician when an appointment is cancelled.",
    reqType: "FUNCTIONAL",
  });
  const depRes = await request.post(`${API}/requirements/${notify.id}/dependencies`, {
    headers,
    data: { targetId: cancel.id, type: "DEPENDS_ON" },
  });
  expect(depRes.status()).toBe(201);

  // ---- Step 3: Organize into epic hierarchy (valid, stable ids, no cycles).
  const epic = await createReq({
    title: "Appointment Booking",
    description: "Epic grouping all booking-related requirements.",
    reqType: "BUSINESS",
  });
  const parented = await patchReq(booking.id, { parentId: epic.id });
  expect(parented.parentId).toBe(epic.id);
  expect(parented.key).toMatch(/^REQ-\d+$/);
  const hierarchyRes = await request.get(`${API}/projects/${projectId}/requirements/hierarchy`, {
    headers,
  });
  expect(hierarchyRes.status()).toBe(200);
  const hierarchy = JSON.stringify(await hierarchyRes.json());
  expect(hierarchy).toContain(epic.key);
  expect(hierarchy).toContain(booking.key);
  const cycle = await request.patch(`${API}/requirements/${epic.id}`, {
    headers,
    data: { parentId: booking.id, expectedVersion: epic.version },
  });
  expect(cycle.status()).toBe(400); // cycle rejected

  // ---- Step 4: Analyze — ambiguity flagged, seeded dup + conflict found,
  // missing criteria reported.
  const ambiguous = await createReq({
    title: "Booking should be fast",
    description: "The booking flow should be very fast and easy to use for everyone.",
    reqType: "NONFUNCTIONAL",
  });
  const qualityRes = await request.post(`${API}/requirements/${ambiguous.id}/quality-analysis`, {
    headers,
    data: {},
  });
  expect(qualityRes.status()).toBe(201);
  const quality = (await qualityRes.json()) as {
    findings: Array<{ dimension: string }>;
  };
  expect(quality.findings.some((f) => f.dimension === "AMBIGUITY")).toBe(true);

  const dupA = await createReq({
    title: "Send booking reminder",
    description: "The system shall send an email reminder 24 hours before the appointment.",
    reqType: "FUNCTIONAL",
  });
  await createReq({
    title: "Send booking reminder",
    description: "The system shall email patients a reminder one day before their appointment.",
    reqType: "FUNCTIONAL",
  });
  const conflictA = await createReq({
    title: "Guest checkout policy",
    description: "The system shall allow guests to book without an account when a referral exists.",
    reqType: "FUNCTIONAL",
  });
  await createReq({
    title: "Guest checkout prohibition",
    description:
      "The system shall never allow guests to book without an account when a referral exists.",
    reqType: "FUNCTIONAL",
  });
  const scanRes = await request.post(`${API}/projects/${projectId}/requirements/dedupe-scan`, {
    headers,
    data: {},
  });
  expect(scanRes.status()).toBe(201);
  const scan = (await scanRes.json()) as {
    pairs: Array<{ aId: string; bId: string; kind: string }>;
  };
  expect(
    scan.pairs.some((p) => p.kind === "DUPLICATE" && (p.aId === dupA.id || p.bId === dupA.id)),
  ).toBe(true);
  expect(scan.pairs.some((p) => p.kind === "CONFLICT")).toBe(true);
  expect(
    scan.pairs.some(
      (p) => (p.aId === conflictA.id || p.bId === conflictA.id) && p.kind === "CONFLICT",
    ),
  ).toBe(true);
  // Missing criteria reported deterministically (cancel has none yet).
  const cancelQualityRes = await request.post(`${API}/requirements/${cancel.id}/quality-analysis`, {
    headers,
    data: {},
  });
  const cancelQuality = (await cancelQualityRes.json()) as {
    findings: Array<{ dimension: string }>;
  };
  expect(cancelQuality.findings.some((f) => f.dimension === "COMPLETENESS")).toBe(true);

  // ---- Step 5: Link evidence + dependency (traceable both ways).
  const evRes = await request.post(`${API}/requirements/${booking.id}/evidence`, {
    headers,
    data: {
      sourceLocation: "Research: booking friction study",
      excerpt: "Patients abandon phone booking after long waits.",
      verificationStatus: "SUPPORTED",
    },
  });
  expect(evRes.status()).toBe(201);
  const traceRes = await request.get(`${API}/projects/${projectId}/requirements/traceability`, {
    headers,
  });
  expect(traceRes.status()).toBe(200);
  expect(JSON.stringify(await traceRes.json())).toContain(booking.key);

  // ---- Step 6: Prioritize MVP scope (dependency warning fires).
  await patchReq(booking.id, { scope: "IN_SCOPE", priority: "MUST" });
  const legacy = await createReq({
    title: "Legacy phone booking",
    description: "The legacy phone-only booking path retained for one clinic.",
    reqType: "FUNCTIONAL",
    scope: "OUT_OF_SCOPE",
  });
  const legacyDep = await request.post(`${API}/requirements/${booking.id}/dependencies`, {
    headers,
    data: { targetId: legacy.id, type: "DEPENDS_ON" },
  });
  expect(legacyDep.status()).toBe(201);
  const warnRes = await request.get(`${API}/projects/${projectId}/requirements/scope-warnings`, {
    headers,
  });
  const warnings = (await warnRes.json()) as Array<{
    requirementKey: string;
    dependsOnKey: string;
    severity: string;
  }>;
  expect(
    warnings.some(
      (w) =>
        w.requirementKey === booking.key && w.dependsOnKey === legacy.key && w.severity === "ERROR",
    ),
  ).toBe(true);

  // ---- Step 7: Approve + MVP Baseline v1.0 (UI baseline panel).
  const reviewSub = await request.post(`${API}/requirements/${booking.id}/reviews`, {
    headers,
    data: { action: "SUBMITTED", rationale: "Journey step 7", reviewerId: "reviewer-journey" },
  });
  expect(reviewSub.status()).toBe(201);
  let bookingNow = await patchReq(booking.id, { lifecycle: "IN_REVIEW" });
  if ((bookingNow.acceptanceCriteria as unknown[]).length === 0) {
    bookingNow = await patchReq(booking.id, {
      acceptanceCriteria: [
        {
          id: `jc-${stamp}`,
          format: "GIVEN_WHEN_THEN",
          text: "Given a patient, when they book, then a confirmation is shown.",
          status: "PENDING",
          verificationMethod: "TEST",
        },
      ],
    });
  }
  const reviewApp = await request.post(`${API}/requirements/${booking.id}/reviews`, {
    headers,
    data: { action: "APPROVED", rationale: "MVP approved", reviewerId: "reviewer-journey" },
  });
  expect(reviewApp.status()).toBe(201);
  const reviewsRes = await request.get(`${API}/requirements/${booking.id}/reviews`, { headers });
  const reviews = (await reviewsRes.json()) as Array<{ action: string; reviewerId: string | null }>;
  expect(reviews.some((r) => r.action === "APPROVED" && r.reviewerId === "reviewer-journey")).toBe(
    true,
  );

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Requirements", exact: true })
    .click({ timeout: 20_000 });
  const workspace = page.getByLabel(/requirements workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const workbench = workspace.getByLabel(/requirements workbench/i);
  const baselinePanel = workbench.getByLabel(/requirement baselines/i);
  await fillTyped(baselinePanel.getByLabel("Baseline name", { exact: true }), "MVP Baseline");
  await fillTyped(baselinePanel.getByLabel("Version label", { exact: true }), "v1.0");
  await baselinePanel.getByRole("button", { name: "Create baseline" }).click({ timeout: 20_000 });
  const baselineBtn = baselinePanel.getByRole("button", { name: "Baseline MVP Baseline v1.0" });
  await expect(baselineBtn).toBeVisible({ timeout: 20_000 });
  await baselineBtn.click({ timeout: 20_000 });
  await expect(baselinePanel.getByLabel(/baseline detail/i)).toContainText(booking.key, {
    timeout: 15_000,
  });

  // ---- Step 8: Change cancellation requirement (revision + diff).
  const cancelV1 = await getReq(cancel.id);
  const cancelEdited = await patchReq(cancel.id, {
    description: "The system shall let a patient cancel a future appointment within two taps.",
  });
  expect(cancelEdited.version).toBe(cancelV1.version + 1);
  const revsRes = await request.get(`${API}/requirements/${cancel.id}/revisions`, { headers });
  const revs = (await revsRes.json()) as Array<{ version: number }>;
  expect(revs.length).toBeGreaterThanOrEqual(2);
  const diffRes = await request.get(`${API}/requirements/${cancel.id}/revisions/diff?from=1`, {
    headers,
  });
  const diff = (await diffRes.json()) as { changes: Array<{ field: string }> };
  expect(diff.changes.some((c) => c.field === "statement")).toBe(true);

  // ---- Step 9: Impact review — dependent flagged, nothing else written.
  const notifyBefore = await getReq(notify.id);
  const impactRes = await request.post(`${API}/requirements/${cancel.id}/impact-preview`, {
    headers,
    data: { patch: { description: "The system shall let a patient cancel within two taps." } },
  });
  expect(impactRes.status()).toBe(201);
  const impact = (await impactRes.json()) as {
    affected: Array<{ entityId: string | null; key: string | null }>;
    summary: string;
  };
  expect(impact.affected.some((a) => a.entityId === notify.id || a.key === notify.key)).toBe(true);
  expect(impact.summary).toMatch(/nothing was written/i);
  const notifyAfter = await getReq(notify.id);
  expect(notifyAfter.version).toBe(notifyBefore.version);

  // ---- Step 10: Engineering handoff via the export panel (UI).
  const exportPanel = workbench.getByLabel("Requirements export", { exact: true });
  await exportPanel
    .getByLabel("Handoff kind", { exact: true })
    .selectOption("ENGINEERING_HANDOFF", { timeout: 20_000 });
  await exportPanel
    .getByRole("button", { name: "Create handoff document" })
    .click({ timeout: 20_000 });
  await expect(exportPanel).toContainText("Created “Engineering handoff”", { timeout: 20_000 });
  const docsRes = await request.get(`${API}/projects/${projectId}/documents`, { headers });
  const docs = (await docsRes.json()) as Array<{ artifactId: string; title: string }>;
  const handoff = docs.find((d) => d.title === "Engineering handoff");
  expect(handoff).toBeTruthy();
  const docRes = await request.get(`${API}/documents/${handoff!.artifactId}`, { headers });
  const doc = (await docRes.json()) as { content: string };
  expect(doc.content).toContain(booking.key);
  expect(doc.content).toContain(legacy.key); // dependency preserved in handoff

  // ---- Step 11: Restore historical revision (copy-forward, links intact).
  const revsBefore = (
    (await (
      await request.get(`${API}/requirements/${cancel.id}/revisions`, { headers })
    ).json()) as unknown[]
  ).length;
  const restoreRes = await request.post(`${API}/requirements/${cancel.id}/revisions/1/restore`, {
    headers,
    data: {},
  });
  expect(restoreRes.status()).toBe(201);
  const restored = (await restoreRes.json()) as Req;
  expect(restored.version).toBeGreaterThan(cancelEdited.version);
  const revsAfter = (
    (await (
      await request.get(`${API}/requirements/${cancel.id}/revisions`, { headers })
    ).json()) as unknown[]
  ).length;
  expect(revsAfter).toBe(revsBefore + 1); // history preserved + one new revision
  const notifyDeps = await request.get(`${API}/requirements/${notify.id}/dependencies`, {
    headers,
  });
  expect(JSON.stringify(await notifyDeps.json())).toContain(cancel.key);

  // ---- Step 12: Security — unauthorized access denied, nothing exposed.
  const signUp = async (name: string, em: string) => {
    const ctx = await pwRequest.newContext();
    const r = await ctx.post(`${API}/auth/sign-up/email`, {
      data: { name, email: em, password: "TestPass123!" },
    });
    expect([200, 201]).toContain(r.status());
    const Cookie = (r.headers()["set-cookie"] ?? "")
      .split(/,(?=\s*[^;]+?=)/)
      .map((c) => c.split(";")[0]!.trim())
      .filter(Boolean)
      .join("; ");
    await ctx.dispose();
    return { Cookie };
  };
  const outsider = await signUp("Journey Outsider", `req-j-out-${stamp}@example.com`);
  const outRead = await request.get(`${API}/requirements/${booking.id}`, { headers: outsider });
  expect(outRead.status()).toBe(404);
  expect(JSON.stringify(await outRead.json())).not.toContain(booking.key);

  const viewerEmail = `req-j-view-${stamp}@example.com`;
  const viewer = await signUp("Journey Viewer", viewerEmail);
  const wsList = (await (await request.get(`${API}/workspaces`, { headers })).json()) as Array<{
    id: string;
    name: string;
  }>;
  const workspaceId = wsList.find((w) => w.name === wsName)!.id;
  const addViewer = await request.post(`${API}/workspaces/${workspaceId}/members`, {
    headers,
    data: { email: viewerEmail, role: "viewer" },
  });
  expect(addViewer.status()).toBe(201);
  const bookingNow2 = await getReq(booking.id);
  const viewerPatch = await request.patch(`${API}/requirements/${booking.id}`, {
    headers: viewer,
    data: { title: "Viewer hijack", expectedVersion: bookingNow2.version },
  });
  expect(viewerPatch.status()).toBe(403);
  expect((await request.get(`${API}/requirements/${booking.id}`)).status()).toBe(401);
});

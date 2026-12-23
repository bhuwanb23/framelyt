import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.8 (Wave H) — evidence & rationale intelligence:
 * stance/kind evidence CRUD with same-project entity provenance,
 * structured rationale completeness, provenance trace assembly,
 * viewer/outsider authorization, evidence panel UI.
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

interface Evidence {
  id: string;
  title: string;
  kind: string;
  stance: string;
  entityId: string | null;
}
interface Provenance {
  rationaleCompleteness: {
    completeCount: number;
    totalSections: number;
    missingSections: string[];
    sections: Record<string, boolean>;
  };
  evidence: Evidence[];
  revisions: Array<{ version: number }>;
  linkedEntities: Array<{ id: string; title: string }>;
}

test("evidence & rationale: CRUD, provenance, completeness, authz, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-h-${stamp}@example.com`;
  const wsName = `DecH WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision H User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Evidence Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Evidence Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const wsList = await request.get(`${API}/workspaces`, { headers: owner });
  const workspaceId = ((await wsList.json()) as Array<{ id: string; name: string }>).find(
    (w) => w.name === wsName,
  )!.id;
  const viewer = await signupViaApi("Decision H Viewer", `dec-h-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-h-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Decision H Outsider", `dec-h-out-${stamp}@example.com`);

  // Decision with partial rationale sections (3 of 6 completeness).
  const decRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Postpone WhatsApp integration",
      question: "Should WhatsApp ship in the MVP?",
      choice: "Postpone WhatsApp to Phase 2",
      rationaleSections: {
        problem: "Template approval lead time is unknown.",
        whySelected: "Email ships first; WhatsApp follows with measured costs.",
      },
      alternatives: [{ id: "alt-wa-1", title: "Ship WhatsApp in MVP" }],
    },
  });
  expect(decRes.status()).toBe(201);
  const decisionId = ((await decRes.json()) as { id: string }).id;
  const dto = (await (
    await request.get(`${API}/decisions/${decisionId}`, { headers: owner })
  ).json()) as {
    evidenceCount: number;
  };
  expect(dto.evidenceCount).toBe(0);

  // Linked entity in the same project (evidence provenance) + a foreign one.
  const goalRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "GOAL",
      title: "Reduce support response time",
      payload: { outcome: "Median first response under 4 hours" },
    },
  });
  expect(goalRes.status()).toBe(201);
  const goalId = ((await goalRes.json()) as { id: string }).id;

  const pj2Res = await request.post(`${API}/workspaces/${workspaceId}/projects`, {
    headers: owner,
    data: { name: `Foreign Project ${stamp}` },
  });
  const pj2Id = ((await pj2Res.json()) as { id: string }).id;
  const foreignRes = await request.post(`${API}/projects/${pj2Id}/entities`, {
    headers: owner,
    data: { type: "GOAL", title: "Foreign goal", payload: { outcome: "Foreign outcome" } },
  });
  expect(foreignRes.status()).toBe(201);
  const foreignId = ((await foreignRes.json()) as { id: string }).id;

  // Create evidence: supporting research with entity provenance.
  const ev1Res = await request.post(`${API}/decisions/${decisionId}/evidence`, {
    headers: owner,
    data: {
      title: "Support ticket analysis",
      kind: "RESEARCH",
      stance: "SUPPORTING",
      summary: "42% of tickets are latency complaints, none ask for WhatsApp.",
      entityId: goalId,
    },
  });
  expect(ev1Res.status()).toBe(201);
  const ev1 = (await ev1Res.json()) as Evidence;
  expect(ev1.entityId).toBe(goalId);

  // Foreign-project entityId is rejected.
  const evBad = await request.post(`${API}/decisions/${decisionId}/evidence`, {
    headers: owner,
    data: { title: "Foreign evidence link", kind: "RESEARCH", entityId: foreignId },
  });
  expect(evBad.status()).toBe(400);

  // Opposing feedback; then patch its stance; then delete it.
  const ev2Res = await request.post(`${API}/decisions/${decisionId}/evidence`, {
    headers: owner,
    data: { title: "Beta user complaint", kind: "CUSTOMER_FEEDBACK", stance: "CONTEXT" },
  });
  expect(ev2Res.status()).toBe(201);
  const ev2 = (await ev2Res.json()) as Evidence;
  const patchRes = await request.patch(`${API}/decisions/${decisionId}/evidence/${ev2.id}`, {
    headers: owner,
    data: { stance: "OPPOSING" },
  });
  expect(patchRes.status()).toBe(200);
  expect(((await patchRes.json()) as Evidence).stance).toBe("OPPOSING");

  // Decision → goal link for the provenance trace.
  const relRes = await request.post(`${API}/entities/${decisionId}/relationships`, {
    headers: owner,
    data: { targetId: goalId, type: "RELATES_TO" },
  });
  expect(relRes.status()).toBe(201);

  // Provenance trace: completeness 4/6 (evidence present), links, history.
  const provRes = await request.get(`${API}/decisions/${decisionId}/provenance`, {
    headers: owner,
  });
  expect(provRes.status()).toBe(200);
  const prov = (await provRes.json()) as Provenance;
  expect(prov.rationaleCompleteness.completeCount).toBe(4);
  expect(prov.rationaleCompleteness.sections.evidence).toBe(true);
  expect(prov.rationaleCompleteness.missingSections).toContain("uncertainty");
  expect(prov.evidence.map((e) => e.id)).toEqual(expect.arrayContaining([ev1.id, ev2.id]));
  expect(prov.revisions.length).toBeGreaterThanOrEqual(1);
  expect(prov.linkedEntities.map((e) => e.id)).toContain(goalId);

  // Delete the opposing evidence; list shrinks.
  const delRes = await request.delete(`${API}/decisions/${decisionId}/evidence/${ev2.id}`, {
    headers: owner,
  });
  expect(delRes.status()).toBe(200);
  const listRes = await request.get(`${API}/decisions/${decisionId}/evidence`, {
    headers: owner,
  });
  const rows = (await listRes.json()) as Evidence[];
  expect(rows.map((e) => e.id)).toEqual([ev1.id]);

  // Viewer cannot write (403); outsider cannot read (404).
  const viewerPost = await request.post(`${API}/decisions/${decisionId}/evidence`, {
    headers: viewer,
    data: { title: "Viewer attempt", kind: "OTHER" },
  });
  expect(viewerPost.status()).toBe(403);
  const outsiderGet = await request.get(`${API}/decisions/${decisionId}/evidence`, {
    headers: outsider,
  });
  expect(outsiderGet.status()).toBe(404);

  // UI: panel shows completeness + evidence; add via form.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Decision explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 20_000 });
  await explorer.getByRole("button", { name: /Postpone WhatsApp/ }).click({ timeout: 20_000 });
  const panel = page.getByLabel("Decision evidence", { exact: true });
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/Rationale completeness: 4\/6/)).toBeVisible({
    timeout: 15_000,
  });
  await expect(panel.getByText(/Support ticket analysis/)).toBeVisible({ timeout: 15_000 });
  await fillSettled(panel.getByLabel("Evidence title", { exact: true }), "Latency metrics Q1");
  await panel.getByRole("button", { name: "Add evidence", exact: true }).click({ timeout: 20_000 });
  await expect(panel.getByText(/Latency metrics Q1/)).toBeVisible({ timeout: 20_000 });
});

import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.14 (Wave B2) — cross-studio impact analysis: analyze
 * runs traversal over recorded relationships (DIRECT/INDIRECT),
 * persists the frozen impactAssessment + full report, AI POTENTIAL
 * layer stays suggestion-only, empty-target CRs 400, authz classes,
 * level-grouped report in the changes panel UI.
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

interface ImpactNode {
  entityId: string;
  entityType: string | null;
  title: string | null;
  level: string;
  depth: number;
  viaType: string | null;
}
interface ImpactReport {
  changeRequestId: string | null;
  sourceEntityIds: string[];
  nodes: ImpactNode[];
  conflicts: Array<{ entityId: string }>;
  generatedAt: string;
}
interface CrView {
  id: string;
  impactAssessment: {
    summary: string;
    affectedEntityIds: string[];
    riskLevel: string | null;
  } | null;
}

test("impact analysis: traversal levels, frozen assessment, authz, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-b2-${stamp}@example.com`;
  const wsName = `DecB2 WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Impact B2 User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Impact Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Impact Project").first()).toBeVisible({ timeout: 15_000 });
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

  const viewer = await signupViaApi("Impact Viewer", `dec-b2-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-b2-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Impact Outsider", `dec-b2-out-${stamp}@example.com`);

  // WhatsApp graph: decision -AFFECTS-> requirement <-IMPLEMENTS- task.
  const decRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: { title: "Launch WhatsApp notifications", question: "Ship WhatsApp?", choice: "Phase 2" },
  });
  expect(decRes.status()).toBe(201);
  const decisionId = ((await decRes.json()) as { id: string }).id;
  const reqRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "REQUIREMENT",
      title: "WhatsApp opt-in flow",
      payload: { statement: "Users opt in to WhatsApp messages" },
    },
  });
  expect(reqRes.status()).toBe(201);
  const requirementId = ((await reqRes.json()) as { id: string }).id;
  const taskRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "TASK",
      title: "Build WhatsApp sender",
      payload: { description: "Sender service for WhatsApp templates" },
    },
  });
  expect(taskRes.status()).toBe(201);
  const taskId = ((await taskRes.json()) as { id: string }).id;
  const goalRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "GOAL",
      title: "WhatsApp launch goal",
      payload: { outcome: "Launch WhatsApp notifications to beta cohort" },
    },
  });
  expect(goalRes.status()).toBe(201);

  expect(
    (
      await request.post(`${API}/decisions/${decisionId}/links`, {
        headers: owner,
        data: { targetId: requirementId, type: "AFFECTS" },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await request.post(`${API}/entities/${taskId}/relationships`, {
        headers: owner,
        data: { targetId: requirementId, type: "IMPLEMENTS" },
      })
    ).status(),
  ).toBe(201);

  // CR targeting the decision; analyze.
  const crRes = await request.post(`${API}/projects/${projectId}/change-requests`, {
    headers: owner,
    data: {
      title: "Drop WhatsApp from Phase 2",
      reason: "Vendor pricing changed; defer WhatsApp notifications",
      targetEntityIds: [decisionId],
    },
  });
  expect(crRes.status()).toBe(201);
  const crId = ((await crRes.json()) as { id: string }).id;

  // Empty-target CR cannot be analyzed.
  const emptyCr = (await (
    await request.post(`${API}/projects/${projectId}/change-requests`, {
      headers: owner,
      data: { title: "No targets", reason: "Nothing targeted" },
    })
  ).json()) as { id: string };
  expect(
    (
      await request.post(`${API}/change-requests/${emptyCr.id}/analyze`, {
        headers: owner,
        data: {},
      })
    ).status(),
  ).toBe(400);
  // No report persisted yet.
  expect(
    (
      await request.get(`${API}/change-requests/${emptyCr.id}/impact-report`, { headers: owner })
    ).status(),
  ).toBe(404);

  const anRes = await request.post(`${API}/change-requests/${crId}/analyze`, {
    headers: owner,
    data: {},
  });
  expect(anRes.status()).toBe(201);
  const report = (await anRes.json()) as ImpactReport;
  expect(report.changeRequestId).toBe(crId);
  expect(report.sourceEntityIds).toContain(decisionId);
  const byId = new Map(report.nodes.map((n) => [n.entityId, n]));
  expect(byId.get(requirementId)?.level).toBe("DIRECT");
  expect(byId.get(requirementId)?.title).toBe("WhatsApp opt-in flow");
  expect(byId.get(taskId)?.level).toBe("INDIRECT");
  expect(byId.get(taskId)?.depth).toBe(2);

  // Persisted report + frozen assessment on the CR.
  const stored = (await (
    await request.get(`${API}/change-requests/${crId}/impact-report`, { headers: owner })
  ).json()) as ImpactReport;
  expect(stored.generatedAt).toBe(report.generatedAt);
  const crAfter = (await (
    await request.get(`${API}/change-requests/${crId}`, { headers: owner })
  ).json()) as CrView;
  expect(crAfter.impactAssessment).toBeTruthy();
  expect(crAfter.impactAssessment!.affectedEntityIds).toContain(requirementId);
  expect(["HIGH", "MEDIUM", "LOW"]).toContain(crAfter.impactAssessment!.riskLevel ?? "");

  // Authz: viewer cannot analyze; outsider cannot read the report.
  expect(
    (
      await request.post(`${API}/change-requests/${crId}/analyze`, { headers: viewer, data: {} })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.get(`${API}/change-requests/${crId}/impact-report`, { headers: outsider })
    ).status(),
  ).toBe(404);

  // UI: changes panel renders the level-grouped report.
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.locator('section[aria-label="Change requests"]');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await panel.getByRole("button", { name: "Analyze impact" }).first().click({ timeout: 20_000 });
  await expect(panel.getByText(/DIRECT \(/).first()).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByText(/WhatsApp opt-in flow/).first()).toBeVisible({ timeout: 20_000 });
});

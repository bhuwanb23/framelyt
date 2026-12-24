import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.21 (Wave I2) — decision reports & digest: record,
 * comparison, history, impact, scope-change, roadmap-impact, and
 * digest reports derive from recorded state only; markdown export
 * is download-only; pending-review dashboard lists awaiting items.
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

interface Report {
  kind: string;
  title: string;
  sections: Array<{ heading: string; lines: string[] }>;
  facts: Record<string, unknown>;
}
interface PendingItem {
  decisionId: string;
  pendingReviewCount: number;
}

test("reports: all kinds from recorded state, md export, pending dashboard, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-rep-${stamp}@example.com`;
  const wsName = `DecRep WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Reports User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Reports Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Reports Project").first()).toBeVisible({ timeout: 15_000 });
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

  const reviewer = await signupViaApi("Reports Reviewer", `dec-rep-rev-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-rep-rev-${stamp}@example.com`, role: "member" },
      })
    ).status(),
  ).toBe(201);
  const reviewerId = (
    (await (await request.get(`${API}/auth/get-session`, { headers: reviewer })).json()) as {
      user: { id: string };
    }
  ).user.id;
  const outsider = await signupViaApi("Reports Outsider", `dec-rep-out-${stamp}@example.com`);

  const created = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Ship WhatsApp MVP",
      question: "Ship WhatsApp?",
      choice: "Yes",
      alternatives: [
        { id: "alt-a", title: "WhatsApp only" },
        { id: "alt-b", title: "Email only" },
      ],
    },
  });
  expect(created.status(), "create decision").toBe(201);
  const decision = (await created.json()) as { id: string; version: number };

  const patched = await request.patch(`${API}/decisions/${decision.id}`, {
    headers: owner,
    data: { title: "Ship WhatsApp MVP (revised)", expectedVersion: decision.version },
  });
  expect(patched.status(), "patch decision").toBe(200);

  // Seed an out-of-scope requirement + an analyzed change request.
  const reqRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "REQUIREMENT",
      title: "Fax notifications",
      payload: { statement: "Send faxes", scope: "OUT_OF_SCOPE" },
    },
  });
  expect(reqRes.status(), "seed requirement").toBe(201);
  const req = (await reqRes.json()) as { id: string };

  const crRes = await request.post(`${API}/projects/${projectId}/change-requests`, {
    headers: owner,
    data: {
      title: "Drop fax notifications",
      reason: "Out of scope",
      reviewerId,
      targetEntityIds: [req.id],
      operations: [{ kind: "SCOPE_REMOVE", targetEntityId: req.id, summary: "Remove fax" }],
    },
  });
  expect(crRes.status(), "create CR").toBe(201);
  const cr = (await crRes.json()) as { id: string };
  const analyzeRes = await request.post(`${API}/change-requests/${cr.id}/analyze`, {
    headers: owner,
    data: {},
  });
  expect(analyzeRes.status(), "analyze impact").toBe(201);

  const getReport = async (path: string, headers: Hdrs = owner) => {
    const res = await request.get(`${API}${path}`, { headers });
    expect(res.status(), `GET ${path}`).toBe(200);
    return (await res.json()) as Report;
  };

  const record = await getReport(`/decisions/${decision.id}/report/record`);
  expect(record.kind).toBe("RECORD");
  expect(record.facts.revisionCount as number).toBeGreaterThanOrEqual(2);
  expect(record.sections.some((s) => s.lines.some((l) => l.includes("Ship WhatsApp MVP")))).toBe(
    true,
  );

  const comparison = await getReport(`/decisions/${decision.id}/report/comparison`);
  expect(comparison.kind).toBe("COMPARISON");
  expect(comparison.sections.some((s) => s.heading === "Ranking (weighted score, 0–10)")).toBe(
    true,
  );

  const history = await getReport(`/decisions/${decision.id}/report/history`);
  expect(history.kind).toBe("HISTORY");
  expect(history.sections[0]?.lines.some((l) => l.startsWith("v1"))).toBe(true);

  const impact = await getReport(`/change-requests/${cr.id}/report/impact`);
  expect(impact.kind).toBe("IMPACT");
  expect(impact.sections.some((s) => s.heading === "Affected entities by level")).toBe(true);

  const scope = await getReport(`/projects/${projectId}/reports/scope-change`);
  expect(scope.kind).toBe("SCOPE_CHANGE");
  expect(scope.facts.outOfScopeRequirements).toBe(1);

  const roadmap = await getReport(`/projects/${projectId}/reports/roadmap-impact`);
  expect(roadmap.kind).toBe("ROADMAP_IMPACT");

  const digest = await getReport(`/projects/${projectId}/reports/digest?days=7`);
  expect(digest.kind).toBe("DIGEST");
  expect(digest.facts.created as number).toBeGreaterThanOrEqual(1);

  // Markdown export: download-only rendering with content-type.
  const mdRes = await request.get(`${API}/projects/${projectId}/reports/digest?days=7&format=md`, {
    headers: owner,
  });
  expect(mdRes.status()).toBe(200);
  expect(mdRes.headers()["content-type"] ?? "").toContain("text/markdown");
  const md = await mdRes.text();
  expect(md).toContain("# Decision digest");
  expect(md).toContain("no approvals or actions are implied");

  // Pending-review dashboard picks up the assigned review.
  const reviewRes = await request.post(`${API}/decisions/${decision.id}/reviews`, {
    headers: owner,
    data: { reviewerId },
  });
  expect(reviewRes.status(), "assign review").toBe(201);
  const pendingRes = await request.get(`${API}/projects/${projectId}/decisions/pending-review`, {
    headers: owner,
  });
  expect(pendingRes.status()).toBe(200);
  const pending = (await pendingRes.json()) as PendingItem[];
  expect(pending.some((p) => p.decisionId === decision.id && p.pendingReviewCount >= 1)).toBe(true);

  // Outsider cannot read reports.
  expect(
    (
      await request.get(`${API}/decisions/${decision.id}/report/record`, { headers: outsider })
    ).status(),
    "outsider record 404",
  ).toBe(404);
  expect(
    (
      await request.get(`${API}/projects/${projectId}/reports/digest`, { headers: outsider })
    ).status(),
    "outsider digest 404",
  ).toBe(404);

  // UI: reports panel loads the record report.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.getByLabel("Decision reports");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await panel.getByLabel("Report decision").selectOption(decision.id);
  await panel.getByRole("button", { name: "Record", exact: true }).click({ timeout: 20_000 });
  await expect(panel.getByText(/Recorded context/)).toBeVisible({ timeout: 20_000 });
});

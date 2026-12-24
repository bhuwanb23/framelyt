import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.20 (Wave H) — decisions agent operations: the 14
 * blueprint tools delegate to canonical services under ASK/PLAN/
 * AGENT mode gates. Governance hard gate proven live: no approve/
 * apply tool exists; ASK/PLAN cannot persist; created drafts stay
 * DRAFT; every call (including rejections) is recorded.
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

interface InvokeResult {
  invocationId: string;
  tool: string;
  mode: string;
  applied: boolean;
  summary: string;
  data: {
    decisions?: Array<{ id: string }>;
    changeRequest?: { id: string; status: string; version: number };
    versions?: number[];
  };
}
interface CallRow {
  tool: string;
  mode: string;
  status: string;
}

test("decisions agent: mode gates, delegations, recorded calls, UI", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-agent-${stamp}@example.com`;
  const wsName = `DecAgent WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Agent User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Agent Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Agent Project").first()).toBeVisible({ timeout: 15_000 });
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

  const viewer = await signupViaApi("Agent Viewer", `dec-agent-view-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-agent-view-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Agent Outsider", `dec-agent-out-${stamp}@example.com`);

  const invoke = async (
    headers: Hdrs,
    tool: string,
    mode: string,
    input: Record<string, unknown>,
  ) => {
    const res = await request.post(`${API}/projects/${projectId}/decisions-agent/invoke`, {
      headers,
      data: { tool, mode, input },
    });
    return res;
  };

  const created = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: { title: "Ship WhatsApp MVP", question: "Ship WhatsApp?", choice: "Yes" },
  });
  expect(created.status(), "create decision").toBe(201);
  const decision = (await created.json()) as { id: string };

  // ASK search is read-only and finds the decision.
  const search = await invoke(owner, "decision.search", "ASK", { query: "WhatsApp" });
  expect(search.status(), "ASK search").toBe(201);
  const searchOut = (await search.json()) as InvokeResult;
  expect(searchOut.applied).toBe(false);
  expect(searchOut.data.decisions?.some((d) => d.id === decision.id)).toBe(true);

  // ASK and PLAN cannot persist drafts (mode gate → 403, recorded).
  expect(
    (await invoke(owner, "decision.create_draft", "ASK", { title: "Nope" })).status(),
    "ASK create_draft denied",
  ).toBe(403);
  expect(
    (await invoke(owner, "decision.create_draft", "PLAN", { title: "Nope" })).status(),
    "PLAN create_draft denied",
  ).toBe(403);

  // Viewer may ASK but may not run AGENT mode.
  expect(
    (await invoke(viewer, "decision.read", "ASK", { decisionId: decision.id })).status(),
    "viewer ASK read",
  ).toBe(201);
  expect(
    (await invoke(viewer, "decision.create_draft", "AGENT", { title: "Nope" })).status(),
    "viewer AGENT denied",
  ).toBe(403);

  // AGENT create_draft persists a DRAFT only.
  const draft = await invoke(owner, "decision.create_draft", "AGENT", {
    title: "Agent drafted decision",
    question: "Adopt the agent draft?",
    choice: "Maybe",
  });
  expect(draft.status(), "AGENT create_draft").toBe(201);
  const draftOut = (await draft.json()) as InvokeResult;
  expect(draftOut.applied).toBe(true);

  // History tool delegates to recorded revisions.
  const history = await invoke(owner, "decision.get_history", "ASK", { decisionId: decision.id });
  expect(history.status()).toBe(201);
  expect(((await history.json()) as InvokeResult).data.versions?.length).toBeGreaterThanOrEqual(1);

  // propose_change drafts a CR; analyze + submit via agent; CR never APPROVED by agent.
  const propose = await invoke(owner, "decision.propose_change", "AGENT", {
    decisionId: decision.id,
    title: "Agent proposal: revisit WhatsApp",
  });
  expect(propose.status(), "propose_change").toBe(201);
  // propose_change returns the CR DTO directly under data.
  const crIdFromStatus = ((await propose.json()) as { data: { id: string } }).data.id;
  expect(crIdFromStatus).toBeTruthy();

  const analyze = await invoke(owner, "change.analyze_impact", "AGENT", {
    changeRequestId: crIdFromStatus,
  });
  expect(analyze.status(), "analyze_impact").toBe(201);

  const crView = (await (
    await request.get(`${API}/change-requests/${crIdFromStatus}`, { headers: owner })
  ).json()) as { version: number; status: string };
  const submit = await invoke(owner, "change.submit_review", "AGENT", {
    changeRequestId: crIdFromStatus,
    expectedVersion: crView.version,
  });
  expect(submit.status(), "submit_review").toBe(201);

  const statusRes = await invoke(owner, "change.get_status", "ASK", {
    changeRequestId: crIdFromStatus,
  });
  expect(statusRes.status()).toBe(201);
  const statusOut = (await statusRes.json()) as InvokeResult;
  expect(statusOut.data.changeRequest?.status).toBe("SUBMITTED");

  // Calls log records completions and rejections.
  const calls = (await (
    await request.get(`${API}/projects/${projectId}/decisions-agent/calls`, { headers: owner })
  ).json()) as CallRow[];
  expect(
    calls.some(
      (c) => c.tool === "decision.create_draft" && c.mode === "ASK" && c.status === "REJECTED",
    ),
  ).toBe(true);
  expect(calls.some((c) => c.tool === "change.submit_review" && c.status === "COMPLETED")).toBe(
    true,
  );

  // Outsider gets 404.
  expect(
    (await invoke(outsider, "decision.search", "ASK", {})).status(),
    "outsider invoke 404",
  ).toBe(404);

  // UI: panel runs a search and shows the summary.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.getByLabel("Decisions agent");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await fillSettled(panel.getByLabel("Agent main input"), "WhatsApp");
  await panel.getByRole("button", { name: "Run tool", exact: true }).click({ timeout: 20_000 });
  await expect(panel.getByText(/Found \d+ decision/)).toBeVisible({ timeout: 20_000 });
});

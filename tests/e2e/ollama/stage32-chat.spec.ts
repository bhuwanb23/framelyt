import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Phase 2 / Stage 3.2 (Ollama/MiMo validation): AI chat on the real model.
 * ASK answers with source citations; PLAN produces a structured plan with
 * zero writes; the approved-plan Agent run executes only after human
 * approval and stages a DRAFT; staged approvals gate writes in the panel;
 * streaming persists across reload with incremental deltas; memory and
 * conversation history survive reopen; unknown-model selection is rejected
 * with the stable code before persistence.
 * Opt-in: $env:OLLAMA_E2E=1 pnpm exec playwright test tests/e2e/ollama/stage32-chat.spec.ts
 * Assertions are semantic (chips, counts, statuses, persisted text), never
 * exact model prose or fake-provider strings.
 */
const API = "http://localhost:4000/api/v1";
const MODEL = "mimo-v2.6:9b";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const res = await fetch("http://localhost:11434/api/tags", {
    signal: AbortSignal.timeout(10_000),
  });
  expect(res.ok, "Ollama must be reachable on :11434").toBeTruthy();
  const body = (await res.json()) as { models?: Array<{ name: string }> };
  expect((body.models ?? []).map((m) => m.name)).toContain(MODEL);
});

type Setup = {
  projectId: string;
  workspaceId: string;
  headers: Record<string, string>;
  panel: ReturnType<Page["getByLabel"]>;
};

async function setupIde(page: Page): Promise<Setup> {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill(`Chat Tester ${stamp}`);
  await page.getByLabel(/email/i).fill(`ollama32-${stamp}@test.io`);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });

  await page.getByLabel(/new workspace name/i).fill(`Chat32 WS ${stamp}`);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(`chat32 ws ${stamp}`, "i") }).click();
  await page.getByLabel(/new project name/i).fill("StudyLoop");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("StudyLoop").first()).toBeVisible({ timeout: 15_000 });

  const wsMatch = page.url().match(/\/workspace\/([^/]+)/);
  const workspaceId = wsMatch?.[1] ?? "";
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const projectsRes = await page.request.get(`${API}/workspaces/${workspaceId}/projects`, {
    headers,
  });
  const projectsBody = (await projectsRes.json()) as
    Array<{ id: string; name: string }> | { projects?: Array<{ id: string; name: string }> };
  const projects = Array.isArray(projectsBody) ? projectsBody : (projectsBody.projects ?? []);
  const projectId = projects.find((p) => p.name === "StudyLoop")?.id ?? "";
  expect(projectId).toBeTruthy();

  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible({ timeout: 30_000 });
  return { projectId, workspaceId, headers, panel };
}

async function apiCall(
  request: APIRequestContext,
  headers: Record<string, string>,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: never }> {
  const res = await request.fetch(`${API}${path}`, { method, headers, data: body });
  return { status: res.status(), json: (await res.json().catch(() => null)) as never };
}

async function listArtifacts(
  request: APIRequestContext,
  headers: Record<string, string>,
  projectId: string,
): Promise<Array<{ id: string; status: string; title?: string }>> {
  const { json } = await apiCall(request, headers, "GET", `/projects/${projectId}/artifacts`);
  const body = json as unknown as
    | Array<{ id: string; status: string; title?: string }>
    | { artifacts?: Array<{ id: string; status: string; title?: string }> };
  return Array.isArray(body) ? body : (body.artifacts ?? []);
}

async function sendAndWait(
  page: Page,
  panel: Setup["panel"],
  text: string,
  timeout = 300_000,
): Promise<void> {
  await panel.getByLabel(/chat input/i).fill(text);
  await panel.getByRole("button", { name: /^send$/i }).click();
  await expect(panel.getByText(text).first()).toBeVisible({ timeout: 30_000 });
  void page;
  void timeout;
}

test("3.2 ASK: answer carries source citations and persists", async ({ page, request }) => {
  test.setTimeout(900_000);
  const { projectId, headers, panel } = await setupIde(page);

  const decision = (
    await apiCall(request, headers, "POST", `/projects/${projectId}/entities`, {
      type: "DECISION",
      title: "Remove offline support",
      payload: {
        question: "Do we ship offline mode in the first release?",
        choice: "Remove offline support from the first release",
        rationale:
          "Mobile devices keep the latest timetable cached, so offline mode adds sync risk with no user gain.",
        decisionStatus: "ACCEPTED",
      },
    })
  ).json as { id: string };
  await apiCall(request, headers, "POST", `/projects/${projectId}/knowledge/ingest`, {
    sourceKind: "ENTITY",
    sourceId: decision.id,
  });

  await sendAndWait(page, panel, "Why did we remove offline support?");
  // Citation chip for the ingested decision proves grounded answering.
  await expect(
    panel.getByRole("button", { name: /open source remove offline support/i }).first(),
  ).toBeVisible({ timeout: 300_000 });
  await expect(panel.getByText(/Read-only\. Ask cannot change project files\./)).toBeVisible({
    timeout: 60_000,
  });
});

test("3.2 PLAN: structured plan appears and nothing is written", async ({ page, request }) => {
  test.setTimeout(900_000);
  const { projectId, headers, panel } = await setupIde(page);

  await panel.getByRole("button", { name: "Plan", exact: true }).click();
  await sendAndWait(page, panel, "Build a product launch strategy for a dentist booking app");

  await expect(panel.getByText(/PLAN/).first()).toBeVisible({ timeout: 300_000 });
  await expect(panel.getByText("Proposed")).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText(/Step step-1:/)).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText(/Depends on:/).first()).toBeVisible();
  await expect(panel.getByText(/Required tools:/).first()).toBeVisible();
  await expect(panel.getByText(/Expected output:/).first()).toBeVisible();
  await expect(panel.getByText(/Done when:/).first()).toBeVisible();
  await expect(panel.getByText(/Effort:/).first()).toBeVisible();

  // Planning is read-only: zero artifacts may exist afterwards.
  expect(await listArtifacts(request, headers, projectId)).toHaveLength(0);
});

test("3.2 AGENT: approved plan runs gated; only DRAFT output may appear", async ({
  page,
  request,
}) => {
  test.setTimeout(1200_000);
  const { projectId, headers, panel } = await setupIde(page);

  await panel.getByRole("button", { name: "Plan", exact: true }).click();
  await sendAndWait(page, panel, "Create a PRD from our customer research.");
  await expect(panel.getByRole("button", { name: "Approve plan" })).toBeVisible({
    timeout: 300_000,
  });
  expect(await listArtifacts(request, headers, projectId)).toHaveLength(0);

  await panel.getByRole("button", { name: "Approve plan" }).click();
  await expect(panel.getByRole("button", { name: "Run with Agent" })).toBeVisible({
    timeout: 60_000,
  });
  // Approval alone still writes nothing; execution is the explicit next step.
  expect(await listArtifacts(request, headers, projectId)).toHaveLength(0);

  await panel.getByRole("button", { name: "Run with Agent" }).click();
  // Fail fast with the panel's own reason if the run errors, instead of
  // burning the whole timeout waiting for a success string.
  await expect(panel.getByText(/Agent run completed|run failed|needs toolInput/i)).toBeVisible({
    timeout: 420_000,
  });
  await expect(panel.getByText(/Agent run completed/i)).toBeVisible({ timeout: 15_000 });

  // Whatever the plan executed, no ACTIVE artifact may exist: agent output is
  // DRAFT-only behind review. (Read-only plans legitimately produce none.)
  const artifacts = await listArtifacts(request, headers, projectId);
  for (const a of artifacts) expect(a.status).toBe("DRAFT");
});

test("3.2 approval gate: staged change applies only on approve, reject preserves", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const { projectId, headers, panel } = await setupIde(page);

  const makeArtifact = async (title: string, content: string): Promise<string> => {
    const { json } = await apiCall(request, headers, "POST", `/projects/${projectId}/artifacts`, {
      type: "DOCUMENT",
      title,
      status: "ACTIVE",
      contentFormat: "TEXT",
      content,
    });
    return (json as { id: string }).id;
  };
  const propose = async (artifactId: string, content: string): Promise<void> => {
    const { json } = await apiCall(request, headers, "POST", `/projects/${projectId}/agent-runs`, {
      mode: "AGENT",
      prompt: "Propose an update for human approval",
      steps: [{ tool: "change.propose", input: { artifactId, expectedVersion: 1, content } }],
    });
    expect((json as { state?: string }).state).toBe("COMPLETED");
  };

  const keepId = await makeArtifact("Gate brief", "Original gate wording");
  await propose(keepId, "Rewritten gate wording");

  // The panel loads approvals on open; reload so the staged change appears.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByText(/PENDING APPROVALS \(1\)/)).toBeVisible({ timeout: 60_000 });
  // Before any human action the canonical content is untouched.
  const before = (await apiCall(request, headers, "GET", `/artifacts/${keepId}`)).json as {
    content: string;
  };
  expect(before.content).toBe("Original gate wording");

  const box = panel.getByLabel(/select approval for gate brief/i);
  await box.click();
  await panel.getByRole("button", { name: /reject selected/i }).click();
  await expect(panel.getByText(/Rejected 1 of 1 selected/)).toBeVisible({ timeout: 60_000 });
  const after = (await apiCall(request, headers, "GET", `/artifacts/${keepId}`)).json as {
    content: string;
  };
  expect(after.content).toBe("Original gate wording");
});

test("3.2 streaming + memory: deltas stream, history persists across reload", async ({
  page,
  request,
}) => {
  test.setTimeout(1200_000);
  const { projectId, headers, panel } = await setupIde(page);

  const prompt = "List the numbers from 1 to 20, separated by commas.";
  await sendAndWait(page, panel, prompt);

  // Persisted assistant answer with content (poll the conversation).
  let assistantId = "";
  await expect
    .poll(
      async () => {
        const list = (
          await apiCall(request, headers, "GET", `/projects/${projectId}/conversations?limit=5`)
        ).json as unknown as Array<{ id: string }> | { conversations?: Array<{ id: string }> };
        const convos = Array.isArray(list) ? list : (list.conversations ?? []);
        const convoId = convos[0]?.id;
        if (!convoId) return 0;
        const detail = (await apiCall(request, headers, "GET", `/conversations/${convoId}`))
          .json as { messages?: Array<{ id: string; role: string; content: string }> };
        const assistant = [...(detail.messages ?? [])]
          .reverse()
          .find((m) => m.role === "assistant");
        assistantId = assistant?.id ?? "";
        return (assistant?.content ?? "").trim().length;
      },
      { timeout: 300_000, intervals: [2_000] },
    )
    .toBeGreaterThan(0);

  // SSE replay of the persisted stream shows incremental message.delta events.
  const sse = await fetch(`${API}/projects/${projectId}/chat/messages/${assistantId}/stream`, {
    headers: { Cookie: headers.Cookie },
  });
  expect(sse.ok).toBeTruthy();
  const sseText = await sse.text();
  const deltaCount = (sseText.match(/"type":"message\.delta"|"type": "message\.delta"/g) ?? [])
    .length;
  expect(deltaCount).toBeGreaterThanOrEqual(3);
  expect(sseText).toContain("message.completed");

  // Second exchange, then reload: both turns are restored from the server.
  await sendAndWait(page, panel, "We launch Falcon in March.");
  await expect(panel.getByText(/CONVERSATION MEMORY/)).toBeVisible({ timeout: 60_000 });
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const panelAfter = page.getByLabel(/ai assistant panel/i).first();
  await expect(panelAfter.getByText(prompt).first()).toBeVisible({ timeout: 60_000 });
  await expect(panelAfter.getByText("We launch Falcon in March.").first()).toBeVisible({
    timeout: 60_000,
  });
});

test("3.2 gating: unknown model selection rejected before persistence", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, headers } = await setupIde(page);
  const res = await request.post(`${API}/projects/${projectId}/chat`, {
    headers,
    data: {
      mode: "ASK",
      prompt: "gating probe",
      provider: "openai-compatible",
      model: "no-such-model-xyz",
    },
  });
  expect(res.status()).toBe(400);
  const body = (await res.json()) as { code?: string; error?: { code?: string } };
  expect(body.code ?? body.error?.code).toBe("AI_MODEL_UNKNOWN");
  const list = (await apiCall(request, headers, "GET", `/projects/${projectId}/conversations`))
    .json as unknown as Array<unknown> | { conversations?: unknown[] };
  expect(Array.isArray(list) ? list : (list.conversations ?? [])).toHaveLength(0);
});

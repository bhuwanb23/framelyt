import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Phase 2 / Stage 3.4 (Ollama/MiMo validation): Document Studio on the real
 * model. AI generation produces a valid editable document; inline AI edit
 * previews apply only on confirm (reject preserves); quality report
 * surfaces findings; comments work; export downloads a real file; living
 * documents flag stale references after a Product Brain change and draft
 * corrections; agent document proposals apply only through approval.
 * Opt-in: $env:OLLAMA_E2E=1 pnpm exec playwright test tests/e2e/ollama/stage34-documents.spec.ts
 * Assertions are semantic (structure, counts, changed/unchanged text),
 * never exact model prose or fake-provider strings.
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

type Setup = { projectId: string; workspaceId: string; headers: Record<string, string> };

async function setupProject(page: Page): Promise<Setup> {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill(`Doc Tester ${stamp}`);
  await page.getByLabel(/email/i).fill(`ollama34-${stamp}@test.io`);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });

  await page.getByLabel(/new workspace name/i).fill(`Doc34 WS ${stamp}`);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(`doc34 ws ${stamp}`, "i") }).click();
  await page.getByLabel(/new project name/i).fill("StudyLoop");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
      { timeout: 60_000 },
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
  return { projectId, workspaceId, headers };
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

async function openDocument(page: Page, title: RegExp): Promise<void> {
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText(title).first().click();
  await expect(page.locator(".tiptap.document-body")).toBeVisible({ timeout: 30_000 });
}

/** Select the first paragraph's line; the Ask-AI bubble is the receipt. */
async function selectFirstParagraph(page: Page, editorBody: ReturnType<Page["locator"]>) {
  const bubble = page.getByRole("button", { name: /ask ai about selection/i });
  for (let attempt = 0; attempt < 3; attempt++) {
    await editorBody.locator("p").first().click();
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    try {
      await expect(bubble).toBeVisible({ timeout: 6_000 });
      return;
    } catch {
      await editorBody.locator("p").first().click();
      await page.keyboard.press("Control+A");
      try {
        await expect(bubble).toBeVisible({ timeout: 6_000 });
        return;
      } catch {
        // retry
      }
    }
  }
  await expect(bubble).toBeVisible({ timeout: 15_000 });
}

async function awaitSuggestion(
  panel: ReturnType<Page["getByLabel"]>,
  original: string,
): Promise<string> {
  const box = panel.getByLabel(/edited suggestion text 1/i);
  let value = "";
  await expect
    .poll(
      async () => {
        value = await box.inputValue().catch(() => "");
        return value.trim().length;
      },
      { timeout: 300_000, intervals: [2_000] },
    )
    .toBeGreaterThan(0);
  expect(value.trim()).not.toBe(original.trim());
  return value;
}

test("3.4 generate -> inline edit (confirm-only) -> quality -> comments -> export", async ({
  page,
}) => {
  test.setTimeout(1200_000);
  await setupProject(page);
  const explorer = page.getByLabel(/project explorer/i);

  // --- AI generation from prompt (Explorer dialog, preview-before-save) ---
  // The Explorer hosts two "Generate with AI" buttons (document + canvas);
  // the document one has no aria-label (canvas-ai.spec disambiguation).
  await explorer
    .locator("button:not([aria-label])")
    .filter({ hasText: "Generate with AI" })
    .click();
  const dialog = page.getByRole("dialog", { name: /generate document with ai/i });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog
    .getByLabel(/generation prompt/i)
    .fill("Write a short PRD for a dentist appointment booking flow");
  await dialog.getByRole("button", { name: /generate preview/i }).click();

  const preview = dialog.getByLabel(/generation preview/i);
  try {
    await expect(preview).toBeVisible({ timeout: 240_000 });
  } catch {
    // Real-model stochasticity can still exhaust server-side repairs on rare
    // runs; a user would simply click Generate again — mirror that once.
    await dialog.getByRole("button", { name: /generate preview/i }).click();
    await expect(preview).toBeVisible({ timeout: 240_000 });
  }
  await expect
    .poll(async () => (await preview.innerText()).trim().length, {
      timeout: 300_000,
      intervals: [3_000],
    })
    .toBeGreaterThan(80);
  await expect(dialog.getByText(/assumptions/i).first()).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole("button", { name: /^create document$/i }).click();

  const editorBody = page.locator(".tiptap.document-body");
  await expect(editorBody).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(async () => (await editorBody.innerText()).trim().length, {
      timeout: 60_000,
      intervals: [2_000],
    })
    .toBeGreaterThan(80);

  // --- Inline AI edit: suggestion previews, reject preserves, accept applies ---
  const original = (await editorBody.locator("p").first().innerText()).trim();
  expect(original.length).toBeGreaterThan(0);
  await selectFirstParagraph(page, editorBody);
  await page.getByRole("button", { name: /ask ai about selection/i }).click();
  const panel = page.getByLabel(/ai edit suggestion/i);
  await expect(panel).toBeVisible({ timeout: 30_000 });
  const firstSuggestion = await awaitSuggestion(panel, original);
  // Nothing applied yet: the original text is still in the editor.
  await expect(editorBody).toContainText(original.slice(0, 40));

  await panel.getByRole("button", { name: /reject suggestion/i }).click();
  // The panel shell stays (history lives there); the suggestion is withdrawn.
  await expect(panel.getByRole("button", { name: /accept suggestion/i })).toHaveCount(0, {
    timeout: 15_000,
  });
  await expect(editorBody).toContainText(original.slice(0, 40));

  await selectFirstParagraph(page, editorBody);
  await page.getByRole("button", { name: /ask ai about selection/i }).click();
  await expect(panel).toBeVisible({ timeout: 30_000 });
  const accepted = await awaitSuggestion(panel, original);
  void firstSuggestion;
  await panel.getByRole("button", { name: /accept suggestion/i }).click();
  // The accepted ops land in the document (replace_block or insert_after are
  // both legitimate model choices; the contract is confirm-before-apply).
  await expect(editorBody).toContainText(accepted.slice(0, 40), { timeout: 30_000 });

  // --- Quality report surfaces findings (deterministic + AI critique) ---
  await page.getByRole("button", { name: /^quality$/i }).click();
  const quality = page.getByRole("region", { name: /document quality/i });
  await expect(quality).toBeVisible({ timeout: 30_000 });
  await quality.getByRole("button", { name: /run quality check/i }).click();
  await expect(quality).toContainText(/COMPLETENESS|CLARITY|EVIDENCE|TESTABILITY/, {
    timeout: 300_000,
  });

  // --- Comments with reply ---
  await selectFirstParagraph(page, editorBody);
  await page.getByRole("button", { name: /^comments/i }).click();
  const comments = page.getByRole("region", { name: /document comments/i });
  await expect(comments).toBeVisible({ timeout: 30_000 });
  await comments.getByLabel(/new comment/i).fill("Please review this claim");
  await comments.getByRole("button", { name: /comment on selection/i }).click();
  await expect(comments).toContainText(/Please review this claim/, { timeout: 30_000 });
  await comments
    .getByLabel(/reply to comment/i)
    .first()
    .fill("Checking it now");
  await comments.getByRole("button", { name: /^reply$/i }).click();
  await expect(comments).toContainText(/Checking it now/, { timeout: 30_000 });

  // --- Export downloads a real file ---
  const downloadPromise = page.waitForEvent("download", { timeout: 60_000 });
  await page.getByRole("button", { name: /^export$/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.md$/);
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const exported = readFileSync(downloadPath!, "utf-8");
  expect(exported.length).toBeGreaterThan(100);
  expect(exported).toContain("#");
});

test("3.4 living document: stale flag after entity change, corrections drafted", async ({
  page,
  request,
}) => {
  test.setTimeout(1200_000);
  const { projectId, headers } = await setupProject(page);

  const entity = (
    await apiCall(request, headers, "POST", `/projects/${projectId}/entities`, {
      type: "REQUIREMENT",
      title: "Google and Microsoft login",
      payload: { statement: "Support Google and Microsoft login", priority: "MUST" },
    })
  ).json as { id: string };
  const content = JSON.stringify({
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: { id: "p-1" },
        content: [{ type: "text", text: "Auth section:" }],
      },
      {
        type: "reference",
        attrs: { id: "ref-login", entityId: entity.id, label: "Google and Microsoft login" },
      },
    ],
  });
  const created = (
    await apiCall(request, headers, "POST", `/projects/${projectId}/documents`, {
      documentType: "PRD",
      title: "Living Doc",
      content,
    })
  ).json as { artifactId: string };
  expect(created.artifactId).toBeTruthy();

  const bumped = await apiCall(request, headers, "PATCH", `/entities/${entity.id}`, {
    payload: { statement: "Support Microsoft login only", priority: "MUST" },
    expectedVersion: 1,
  });
  expect(bumped.status).toBe(200);

  await openDocument(page, /living doc/i);
  await page.getByRole("button", { name: /check for updates/i }).click();
  const updates = page.getByRole("region", { name: /document updates/i });
  await expect(updates).toBeVisible({ timeout: 30_000 });
  await expect(updates).toContainText(/Google and Microsoft login/);
  await expect(updates).toContainText(/stale/i);

  await updates.getByRole("button", { name: /draft corrections/i }).click();
  const panel = page.getByLabel(/ai edit suggestion/i);
  await expect(panel).toBeVisible({ timeout: 60_000 });
  await expect(panel).toContainText(/change/i, { timeout: 300_000 });
});

test("3.4 agent document proposal applies only through panel approval", async ({
  page,
  request,
}) => {
  test.setTimeout(900_000);
  const { projectId, headers } = await setupProject(page);

  const doc = (
    await apiCall(request, headers, "POST", `/projects/${projectId}/artifacts`, {
      type: "DOCUMENT",
      title: "Gate Doc",
      status: "ACTIVE",
      contentFormat: "TEXT",
      content: "Original gate body",
    })
  ).json as { id: string };
  const run = (
    await apiCall(request, headers, "POST", `/projects/${projectId}/agent-runs`, {
      mode: "AGENT",
      prompt: "Propose an update for human approval",
      steps: [
        {
          tool: "change.propose",
          input: { artifactId: doc.id, expectedVersion: 1, content: "Approved new body" },
        },
      ],
    })
  ).json as { state?: string };
  expect(run.state).toBe("COMPLETED");

  // Panel loads approvals on open; reload so the staged change appears.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel.getByText(/PENDING APPROVALS \(1\)/)).toBeVisible({ timeout: 60_000 });
  const before = (await apiCall(request, headers, "GET", `/artifacts/${doc.id}`)).json as {
    content: string;
  };
  expect(before.content).toBe("Original gate body");

  await panel.getByLabel(/select approval for gate doc/i).click();
  await panel.getByRole("button", { name: /approve selected/i }).click();
  await expect(panel.getByText(/Approved 1 of 1 selected/)).toBeVisible({ timeout: 60_000 });
  const after = (await apiCall(request, headers, "GET", `/artifacts/${doc.id}`)).json as {
    content: string;
  };
  expect(after.content).toBe("Approved new body");
});

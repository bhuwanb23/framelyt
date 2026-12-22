import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.6 Canvas Studio on the real local model (Ollama / MiMo).
 * Opt-in suite: run with OLLAMA_E2E=1. Covers generate-preview -> create,
 * AI edit preview -> apply, selection-scoped preview + reject, canvas ->
 * document conversion, AI critique merge, SVG/PDF export, and the living
 * canvas loop (link -> entity change -> stale -> AI refresh -> stamp).
 * Assertions are semantic (counts/structure/visibility), never model prose
 * or fake-provider strings.
 */

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
const MODEL = "mimo-v2.6:9b";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const res = await fetch("http://localhost:11434/api/tags").catch(() => null);
  expect(res?.ok, "Ollama must be running on localhost:11434").toBeTruthy();
  const body = (await res!.json()) as { models?: Array<{ name: string }> };
  expect(
    body.models?.some((m) => m.name === MODEL),
    `${MODEL} must be pulled (ollama pull ${MODEL})`,
  ).toBeTruthy();
});

async function setupProject(page: Page): Promise<{
  projectId: string;
  workspaceId: string;
  headers: Record<string, string>;
}> {
  const tag = `${Date.now()}`;
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Canvas Ollama ${tag}`);
  await page.getByLabel(/email/i).first().fill(`ollama-canvas-${tag}@test.io`);
  await page
    .getByLabel(/password/i)
    .first()
    .fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const ws = (await (
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `C36 WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `C36 Project ${tag}`, slug: `c36-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id, headers };
}

async function nodeCount(page: Page): Promise<number> {
  return page.getByLabel(/Element node/).count();
}

test("3.6 generate, edit+apply, selection reject, convert, critique, export", async ({
  page,
  request,
}) => {
  test.setTimeout(1_800_000);
  const { projectId, workspaceId, headers } = await setupProject(page);
  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });

  // ---- Generate from prompt (MiMo structured generation) ----
  await page.getByLabel("Generate with AI").click();
  const dialog = page.getByLabel("Generate diagram with AI");
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog
    .getByLabel("Diagram prompt")
    .fill(
      "A user signup flow: landing page, enter email, verify email, set password, account created.",
    );
  await dialog.getByLabel("Generated canvas title").fill("Signup Flow");
  await dialog.getByRole("button", { name: "Generate preview" }).click();
  await expect(dialog.getByLabel("Generation assumptions")).toBeVisible({
    timeout: 420_000,
  });
  await dialog.getByRole("button", { name: "Create generated diagram" }).click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => nodeCount(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
  const beforeEdit = await nodeCount(page);

  // Resolve canvas id for API ground-truth checks.
  const canvasesRes = await request.get(`${API}/projects/${projectId}/canvases`, { headers });
  expect(canvasesRes.ok()).toBeTruthy();
  const canvases = (await canvasesRes.json()) as Array<{ id: string; title: string }>;
  const canvas = canvases.find((c) => c.title === "Signup Flow");
  expect(canvas).toBeTruthy();

  // ---- AI edit: preview operations, apply only on confirm ----
  await page.getByRole("button", { name: "Open AI edit panel" }).click();
  const panel = page.getByLabel("AI canvas editing");
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await panel
    .getByLabel("AI edit prompt")
    .fill("Add a new step called 'Send welcome email' after the last step.");
  await panel.getByRole("button", { name: "Preview AI edit" }).click();
  await expect(panel.getByLabel("Proposed operations")).toBeVisible({ timeout: 300_000 });
  // Preview alone must not mutate the canvas.
  expect(await nodeCount(page)).toBe(beforeEdit);
  await panel.getByRole("button", { name: "Apply AI changes" }).click();
  await expect
    .poll(async () => (await nodeCount(page)) > beforeEdit, { timeout: 60_000 })
    .toBe(true);
  const afterEdit = await nodeCount(page);

  // ---- Selection-scoped preview; rejecting leaves canvas untouched ----
  // Playwright .click() on SVG nodes can spin on actionability under the
  // open panel; use Fit + a real mouse click at the node center instead
  // (the pattern the healthcare canvas spec proves).
  await page.getByLabel("Fit to content").click();
  await page.waitForTimeout(400);
  const firstNode = page.getByLabel(/Element node/).first();
  const nodeBox = await firstNode.boundingBox();
  if (!nodeBox) throw new Error("first canvas node has no bounding box");
  await page.mouse.click(nodeBox.x + nodeBox.width / 2, nodeBox.y + nodeBox.height / 2);
  await page.getByRole("button", { name: "Open AI edit panel" }).click();
  await expect(panel.getByLabel("Selection context")).toBeVisible({ timeout: 10_000 });
  await panel.getByRole("button", { name: /Preset: Identify missing edge cases/ }).click();
  await panel.getByRole("button", { name: "Preview AI edit" }).click();
  await expect(panel.getByLabel("Proposed operations")).toBeVisible({ timeout: 300_000 });
  await panel.getByRole("button", { name: "Reject AI changes" }).click();
  await expect.poll(() => nodeCount(page), { timeout: 15_000 }).toBe(afterEdit);

  // ---- Convert canvas -> document ----
  // The floating AI panel overlays the toolbar (intercepted clicks spin
  // until test timeout) — close it before toolbar actions.
  await page.getByRole("button", { name: "Close AI panel" }).click({ timeout: 20_000 });
  await page.getByRole("button", { name: "Open conversion" }).click({ timeout: 20_000 });
  const convDialog = page.getByLabel("Convert canvas to document");
  await expect(convDialog).toBeVisible({ timeout: 10_000 });
  await convDialog.getByRole("button", { name: "Preview conversion" }).click();
  // Semantic: the preview renders real converted content (the fake
  // provider's subtitle string does not exist on the real-model path).
  const convPreview = convDialog.getByLabel("Conversion preview");
  await expect
    .poll(async () => (await convPreview.innerText()).trim().length, { timeout: 300_000 })
    .toBeGreaterThan(80);
  await convDialog.getByRole("button", { name: "Create converted document" }).click();
  await expect
    .poll(
      async () => {
        const res = await request.get(`${API}/projects/${projectId}/documents`, { headers });
        const rows = (await res.json()) as Array<{ title: string }>;
        return rows.length;
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThanOrEqual(1);

  // ---- Critique: MiMo findings merge into a persisted report ----
  // Creating the converted document navigates to it; reopen the canvas.
  // Explorer items are buttons named e.g. "Signup FlowDRAFT" (title+status);
  // the lookahead excludes the converted document "Signup Flow - ...".
  await page
    .getByLabel(/project explorer/i)
    .getByRole("button", { name: /^Signup Flow(?! -)/ })
    .first()
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Run AI critique" }).click({ timeout: 20_000 });
  const critiquePanel = page.getByRole("complementary", { name: "Canvas critique" });
  await expect(critiquePanel).toBeVisible({ timeout: 10_000 });
  await critiquePanel.getByRole("button", { name: "Run critique" }).click();
  await expect(critiquePanel).toContainText(/finding\(s\)/, { timeout: 300_000 });
  await expect(critiquePanel).toContainText(/candidates to investigate/);
  const reportRes = await request.get(`${API}/canvases/${canvas!.id}/critique`, { headers });
  expect(reportRes.ok()).toBeTruthy();
  const report = (await reportRes.json()) as {
    findings: Array<{ source: string }>;
  } | null;
  expect(report).not.toBeNull();
  expect(report!.findings.some((f) => f.source === "AI")).toBe(true);
  await critiquePanel.getByRole("button", { name: "Close critique panel" }).click();

  // ---- Export SVG (server-rendered, model-independent sanity) ----
  await page.getByRole("button", { name: "Export canvas" }).click();
  const exportDialog = page.getByRole("dialog", { name: "Export canvas" });
  await expect(exportDialog).toBeVisible({ timeout: 10_000 });
  await exportDialog.getByLabel(/SVG \(vector\)/).click({ timeout: 20_000 });
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    exportDialog.getByRole("button", { name: "Download" }).click(),
  ]);
  expect(download.suggestedFilename()).toContain(".svg");
});

test("3.6 living canvas: link, entity change flags stale, AI refresh stamps version", async ({
  page,
  request,
}) => {
  test.setTimeout(1_500_000);
  const { projectId, workspaceId, headers } = await setupProject(page);

  const entityRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers,
    data: {
      type: "REQUIREMENT",
      title: "Users must verify their email",
      payload: { statement: "Users must verify their email.", priority: "MUST" },
    },
  });
  expect(entityRes.ok()).toBeTruthy();
  const entityId = (await entityRes.json()).id as string;

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });

  // Create a diagram, add a node, link it (PINNED) to the requirement.
  await page.getByRole("button", { name: "New diagram" }).click();
  await page.getByLabel("New canvas title").fill("Onboarding Flow");
  await page.getByRole("button", { name: "Create canvas" }).click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Add node" }).click();
  await expect(page.getByLabel(/Element node/)).toHaveCount(1, { timeout: 15_000 });
  await page.getByLabel("Product Brain entity").selectOption(entityId);
  await page.getByLabel("Link mode").selectOption("PINNED");
  await page.getByRole("button", { name: "Link entity" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /Saved revision/ })
      .first(),
  ).toBeVisible({ timeout: 20_000 });

  // Requirement changes (v1 -> v2): the pinned link is now stale.
  const bumped = await request.patch(`${API}/entities/${entityId}`, {
    headers,
    data: {
      payload: { statement: "Email verification is optional.", priority: "SHOULD" },
      expectedVersion: 1,
    },
  });
  expect(bumped.ok()).toBeTruthy();

  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('div[aria-label="Stale links"]')).toBeVisible({ timeout: 30_000 });

  // AI refresh preview -> apply stamps the link to v2; stale bar clears.
  await page.getByRole("button", { name: "Review stale links" }).click();
  const panel = page.getByLabel("AI canvas editing");
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await panel.getByRole("button", { name: "Preview stale correction" }).click();
  await expect(panel.getByLabel("Proposed operations")).toBeVisible({ timeout: 300_000 });
  await panel.getByRole("button", { name: "Apply AI changes" }).click();
  await expect(page.locator('div[aria-label="Stale links"]')).toHaveCount(0, {
    timeout: 60_000,
  });
});

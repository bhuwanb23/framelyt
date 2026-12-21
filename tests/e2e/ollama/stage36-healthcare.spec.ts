import { expect, test, type Page, type APIRequestContext } from "@playwright/test";

/**
 * Stage 3.6 capstone on the real local model (Ollama / MiMo), opt-in via
 * OLLAMA_E2E=1: the healthcare appointment scenario (blueprint §26) with
 * MiMo driving generation/edit/refresh instead of the test provider,
 * document -> diagram conversion with provenance, and canvas authz.
 * Semantic assertions only — no fake-provider strings or exact counts.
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
  await page.getByLabel(/name/i).first().fill(`Health Ollama ${tag}`);
  await page.getByLabel(/email/i).first().fill(`ollama-health-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `HC WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `HC Project ${tag}`, slug: `hc-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id, headers };
}

async function nodeCount(page: Page): Promise<number> {
  return page.getByLabel(/Element node/).count();
}

test("3.6 healthcare capstone on MiMo: generate, edit, link, stale, refresh", async ({
  page,
  request,
}) => {
  test.setTimeout(1_800_000);
  const { projectId, workspaceId, headers } = await setupProject(page);

  const entityRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers,
    data: {
      type: "REQUIREMENT",
      title: "Patients can reschedule appointments",
      payload: { statement: "Patients can reschedule appointments.", priority: "MUST" },
    },
  });
  expect(entityRes.ok()).toBeTruthy();
  const entityId = (await entityRes.json()).id as string;

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });

  // Generate: the prompt drives the booking flow on MiMo.
  await page.getByLabel("Generate with AI").click();
  const genDialog = page.getByLabel("Generate diagram with AI");
  await expect(genDialog).toBeVisible({ timeout: 10_000 });
  await genDialog
    .getByLabel("Diagram prompt")
    .fill(
      "Generate a patient appointment-booking flow: search for doctors, choose a time slot, pay, and get confirmation.",
    );
  await genDialog.getByLabel("Generated canvas title").fill("Healthcare Appointment Booking");
  await genDialog.getByRole("button", { name: "Generate preview" }).click();
  await expect(genDialog.getByLabel("Generation assumptions")).toBeVisible({
    timeout: 300_000,
  });
  await genDialog.getByRole("button", { name: "Create generated diagram" }).click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => nodeCount(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(4);
  const generatedCount = await nodeCount(page);

  // Edit: add rescheduling via AI (preview -> apply only).
  await page.getByRole("button", { name: "Open AI edit panel" }).click();
  const aiPanel = page.getByLabel("AI canvas editing");
  await expect(aiPanel).toBeVisible({ timeout: 10_000 });
  await aiPanel.getByLabel("AI edit prompt").fill("Add appointment rescheduling");
  await aiPanel.getByRole("button", { name: "Preview AI edit" }).click();
  await expect(aiPanel.getByLabel("Proposed operations")).toBeVisible({ timeout: 300_000 });
  await aiPanel.getByRole("button", { name: "Apply AI changes" }).click();
  await expect
    .poll(
      async () =>
        (await nodeCount(page)) > generatedCount ||
        (await page.getByText(/reschedul/i).count()) > 0,
      { timeout: 60_000 },
    )
    .toBe(true);

  // Link the appended node to the canonical requirement (pinned).
  await page.getByLabel("Fit to content").click();
  await page.waitForTimeout(400);
  const addedNode = page.getByLabel(/Element node/).last();
  const box = await addedNode.boundingBox();
  if (!box) throw new Error("added node has no bounding box");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByLabel("Product Brain entity").selectOption(entityId);
  await page.getByLabel("Link mode").selectOption("PINNED");
  await page.getByRole("button", { name: "Link entity" }).click({ timeout: 20_000 });
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /Saved revision/ })
      .first(),
  ).toBeVisible({ timeout: 20_000 });

  // The requirement changes: pinned reference goes stale.
  const bumped = await request.patch(`${API}/entities/${entityId}`, {
    headers,
    data: {
      payload: { statement: "Patients can reschedule up to 24 hours ahead.", priority: "MUST" },
      expectedVersion: 1,
    },
  });
  expect(bumped.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('div[aria-label="Stale links"]')).toBeVisible({ timeout: 30_000 });

  // Approve the MiMo-suggested correction; stale bar clears after stamping.
  await page.getByRole("button", { name: "Review stale links" }).click();
  await expect(aiPanel).toBeVisible({ timeout: 15_000 });
  await aiPanel.getByRole("button", { name: "Preview stale correction" }).click();
  await expect(aiPanel.getByLabel("Proposed operations")).toBeVisible({ timeout: 300_000 });
  await aiPanel.getByRole("button", { name: "Apply AI changes" }).click();
  await expect(page.locator('div[aria-label="Stale links"]')).toHaveCount(0, {
    timeout: 120_000,
  });
});

async function seedDocument(
  request: APIRequestContext,
  headers: Record<string, string>,
  projectId: string,
  title: string,
): Promise<void> {
  const content = JSON.stringify({
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { id: "h-1", level: 2 },
        content: [{ type: "text", text: "Booking requirements" }],
      },
      {
        type: "paragraph",
        attrs: { id: "p-1" },
        content: [
          {
            type: "text",
            text: "Users search for doctors, then book an appointment. Payment follows booking.",
          },
        ],
      },
    ],
  });
  const created = await request.post(`${API}/projects/${projectId}/documents`, {
    headers,
    data: { documentType: "PRD", title, content },
  });
  expect(created.ok()).toBeTruthy();
}

test("3.6 document -> diagram conversion with provenance, and canvas authz", async ({
  page,
  request,
}) => {
  test.setTimeout(1_500_000);
  const { projectId, workspaceId, headers } = await setupProject(page);
  await seedDocument(request, headers, projectId, "Booking PRD");

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText("Booking PRD").first().click();
  const body = page.locator(".tiptap.document-body");
  await expect(body).toBeVisible({ timeout: 30_000 });
  await body.click();

  // MiMo converts the document to a diagram; provenance stays visible.
  await page.getByRole("button", { name: "Convert to diagram" }).click();
  const dialog = page.getByLabel("Convert document to diagram");
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole("button", { name: "Preview diagram conversion" }).click();
  const provenance = dialog.getByLabel("Relationship provenance");
  await expect(provenance).toContainText(/Explicit|Inferred|Missing/, { timeout: 300_000 });

  await dialog.getByRole("button", { name: "Create diagram from document" }).click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => nodeCount(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(2);

  // ---- Authz: anonymous 401, outsider 404 on the created canvas ----
  const canvasesRes = await request.get(`${API}/projects/${projectId}/canvases`, { headers });
  expect(canvasesRes.ok()).toBeTruthy();
  const canvases = (await canvasesRes.json()) as Array<{ id: string }>;
  expect(canvases.length).toBeGreaterThan(0);
  const canvasId = canvases[0]!.id;

  const anon = await request.get(`${API}/canvases/${canvasId}`);
  expect(anon.status()).toBe(401);

  const outsiderStamp = Date.now();
  const signUp = await request.post(`${API}/auth/sign-up/email`, {
    data: {
      name: "Outsider",
      email: `ollama-hc-outsider-${outsiderStamp}@example.com`,
      password: "TestPass123!",
    },
    headers: { Origin: "http://localhost:3000" },
  });
  expect(signUp.ok()).toBeTruthy();
  const rawCookie = signUp.headers()["set-cookie"] ?? "";
  const outsiderCookie = rawCookie
    .split(",")
    .map((part) => part.trim().split(";")[0])
    .filter(Boolean)
    .join("; ");
  const outsiderGet = await request.get(`${API}/canvases/${canvasId}`, {
    headers: { Cookie: outsiderCookie },
  });
  expect(outsiderGet.status()).toBe(404);
});

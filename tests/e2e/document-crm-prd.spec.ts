import {
  expect,
  request as pwRequest,
  test,
  type Page,
  type APIRequestContext,
} from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * 3.4.20 (§24): the CRM Product PRD end-to-end scenario.
 * One hero document through: template create → AI section generate →
 * manual edit + autosave/new revision → inline AI rewrite (accept) →
 * link requirement + research citation (evidence supported) → bump
 * the requirement elsewhere → impact flags stale → draft correction
 * accepted (unrelated block byte-identical) → export MD + DOCX →
 * restore v1 (new revision, content back) → outsider denied (404).
 * Fake test provider throughout (no live AI in this environment).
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

async function setupProject(
  page: Page,
  stamp: number,
  workspaceName: string,
): Promise<{ projectId: string; headers: Record<string, string> }> {
  const email = `crmprd-${stamp}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await fillSettled(page.getByLabel(/name/i), "CRM PRD User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), workspaceName);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(workspaceName, "i") }).click();
  await fillSettled(page.getByLabel(/new project name/i), "CRM Project");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("CRM Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  return { projectId, headers };
}

async function openDocument(page: Page, title: string): Promise<void> {
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText(new RegExp(title)).first().click();
  await expect(page.locator(".tiptap.document-body:visible")).toBeVisible({ timeout: 30_000 });
}

/**
 * Single dialog handler with a shared answer queue. (Registering one
 * page.on("dialog") per call would stack handlers — every handler
 * fires per dialog and stale queues would answer with "".)
 */
const dialogQueues = new WeakMap<Page, string[]>();
function dialogAnswers(page: Page, answers: string[]): void {
  let queue = dialogQueues.get(page);
  if (!queue) {
    queue = [];
    dialogQueues.set(page, queue);
    const q = queue;
    page.on("dialog", async (dialog) => {
      await dialog.accept(q.shift() ?? "");
    });
  }
  queue.push(...answers);
}

/** Select a paragraph and wait for the selection BubbleMenu. */
async function openBubbleFor(
  page: Page,
  editorBody: ReturnType<Page["locator"]>,
  text: string,
): Promise<void> {
  const bubble = page.getByRole("button", { name: /ask ai about selection/i });
  for (let attempt = 0; attempt < 3; attempt++) {
    await editorBody.getByText(text).click();
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    try {
      await expect(bubble).toBeVisible({ timeout: 6_000 });
      return;
    } catch {
      // Retry with select-all (fake provider anchors to first selected block).
    }
    await editorBody.getByText(text).click();
    await page.keyboard.press("Control+A");
    try {
      await expect(bubble).toBeVisible({ timeout: 6_000 });
      return;
    } catch {
      // Next attempt.
    }
  }
  await expect(bubble).toBeVisible({ timeout: 15_000 });
}

type JsonBlock = { type?: string; content?: unknown; [k: string]: unknown };

function blockText(block: JsonBlock): string {
  const parts: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node && typeof node === "object") {
      const n = node as { text?: unknown; content?: unknown };
      if (typeof n.text === "string") parts.push(n.text);
      walk(n.content);
    }
  };
  walk(block.content);
  return parts.join(" ");
}

test("3.4.20 CRM PRD scenario: template → generate → edit → inline AI → connect → stale → approve → export → restore → outsider denied", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now() + 3420;
  const { projectId, headers } = await setupProject(page, stamp, "CRM WS");
  const api = "http://localhost:4000/api/v1";
  const editorBody = page.locator(".tiptap.document-body:visible");
  const savedLabel = page.getByLabel(/save status: saved/i);

  // Seed Product Brain: the requirement we will link, and a metric we
  // ingest into Knowledge as supporting research evidence.
  const reqRes = await request.post(`${api}/projects/${projectId}/entities`, {
    headers,
    data: {
      type: "REQUIREMENT",
      title: "SSO login for enterprise accounts",
      payload: { statement: "Users sign in with company SSO", priority: "MUST" },
    },
  });
  expect(reqRes.ok()).toBeTruthy();
  const requirementId = (await reqRes.json()).id as string;

  const metricRes = await request.post(`${api}/projects/${projectId}/entities`, {
    headers,
    data: {
      type: "METRIC",
      title: "Checkout latency",
      payload: {
        metricName: "Checkout latency p95",
        definition: "Checkout latency p95 is 240ms in production",
        unit: "ms",
      },
    },
  });
  expect(metricRes.ok()).toBeTruthy();
  const metricId = (await metricRes.json()).id as string;
  const ingest = await request.post(`${api}/projects/${projectId}/knowledge/ingest`, {
    headers,
    data: { sourceKind: "ENTITY", sourceId: metricId },
  });
  expect(ingest.ok()).toBeTruthy();

  // ---- Step 1: create a PRD from the template library (UI). ----
  const explorer = page.getByLabel(/project explorer/i);
  const templateSelect = explorer.getByLabel(/document template/i);
  await expect
    .poll(async () => templateSelect.locator("option").count(), { timeout: 20_000 })
    .toBeGreaterThan(5);
  await templateSelect.selectOption({ label: "PRD" });
  await explorer.getByLabel(/template variable product_name/i).fill("Acme CRM");
  await explorer.getByRole("button", { name: /^new document$/i }).click();
  await expect(editorBody).toBeVisible({ timeout: 20_000 });
  await expect(editorBody).toContainText("Problem");
  await expect(editorBody).toContainText("Requirements");

  // Name the hero document, then resolve its id for API assertions.
  const titleInput = page.locator('input[id^="document-title-"]');
  await fillSettled(titleInput, "CRM PRD");
  await expect(savedLabel).toBeVisible({ timeout: 20_000 });
  const docsRes = await request.get(`${api}/projects/${projectId}/documents`, { headers });
  const docs = (await docsRes.json()) as Array<{ artifactId: string; title: string }>;
  const hero = docs.find((d) => d.title === "CRM PRD");
  expect(hero).toBeTruthy();
  const docId = hero!.artifactId;

  const getBlocks = async (): Promise<JsonBlock[]> => {
    const res = await request.get(`${api}/documents/${docId}`, { headers });
    expect(res.ok()).toBeTruthy();
    const body = (await res.json()) as { content: string; currentRevision: number };
    const parsed = JSON.parse(body.content) as { content: JsonBlock[] };
    return parsed.content;
  };
  const getRevisionCount = async (): Promise<number> => {
    const res = await request.get(`${api}/artifacts/${docId}/versions`, { headers });
    expect(res.ok()).toBeTruthy();
    return ((await res.json()) as unknown[]).length;
  };

  // ---- Step 2: AI-generate content into the PRD (Generate section). ----
  dialogAnswers(page, [
    "Onboarding improvements",
    "Generate a PRD section for improving customer onboarding using our existing research.",
  ]);
  await page.getByRole("button", { name: /generate section/i }).click();
  await expect(editorBody).toContainText("Onboarding improvements", { timeout: 30_000 });
  await expect(savedLabel).toBeVisible({ timeout: 30_000 });

  // ---- Step 3: manual edit → autosave creates a new revision. ----
  const revisionsBeforeEdit = await getRevisionCount();
  await editorBody.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Manual zebra kickoff note.");
  await expect(savedLabel).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(async () => getRevisionCount(), { timeout: 20_000 })
    .toBeGreaterThan(revisionsBeforeEdit);
  // (Knowledge indexing rides the artifact update path; the revision
  // assertion above is the durable §24 step-3 evidence.)

  // ---- Step 4: inline AI rewrite of the vague paragraph, accept. ----
  await openBubbleFor(page, editorBody, "Manual zebra kickoff note.");
  await page.getByRole("button", { name: /ask ai about selection/i }).click();
  const aiPanel = page.getByLabel(/ai edit suggestion/i);
  await expect(aiPanel).toBeVisible({ timeout: 15_000 });
  await expect(aiPanel.getByLabel(/edited suggestion text 1/i)).toHaveValue(/Rewritten selection/, {
    timeout: 30_000,
  });
  await aiPanel.getByRole("button", { name: /accept suggestion/i }).click();
  await expect(editorBody).toContainText("Rewritten selection", { timeout: 20_000 });
  await expect(editorBody).toContainText("Problem");

  // ---- Step 5: connect requirement + research; evidence resolves. ----
  await editorBody.click();
  await page.keyboard.press("Control+End");
  dialogAnswers(page, ["SSO", "1"]);
  const savedAfterLink = page.waitForResponse(
    (res) => res.url().includes("/documents/") && res.request().method() === "PATCH",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /link entity/i }).click();
  await expect(page.locator("[data-reference-chip]")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-reference-chip]")).toContainText("SSO login");
  await savedAfterLink;

  // Insert the citation WITHOUT moving the caret: the previous chip is
  // still node-selected, and the editor must compose the inserts
  // instead of replacing the requirement chip (3.4.20 audit fix).
  dialogAnswers(page, ["latency", "1"]);
  const savedAfterCite = page.waitForResponse(
    (res) => res.url().includes("/documents/") && res.request().method() === "PATCH",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /insert citation/i }).click();
  await expect(page.locator(".doc-citation-chip")).toBeVisible({ timeout: 15_000 });
  await savedAfterCite;
  // The requirement chip must survive the citation insert + autosave
  // (citation chips share the data-reference-chip attr; requirement
  // chips carry the doc-reference-chip class).
  await expect(page.locator(".doc-reference-chip")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".doc-reference-chip")).toContainText("SSO login");

  await page.getByRole("button", { name: /^evidence$/i }).click();
  const evidence = page.getByRole("region", { name: /^evidence$/i });
  await expect(evidence).toBeVisible({ timeout: 15_000 });
  await expect(evidence).toContainText(/supported/i);

  // ---- Step 6: change the canonical requirement elsewhere. ----
  const entityRes = await request.get(`${api}/entities/${requirementId}`, { headers });
  expect(entityRes.ok()).toBeTruthy();
  const entityVersion = ((await entityRes.json()) as { version: number }).version;
  const bumpedReq = await request.patch(`${api}/entities/${requirementId}`, {
    headers,
    data: {
      payload: { statement: "Users sign in with Microsoft SSO only", priority: "MUST" },
      expectedVersion: entityVersion,
    },
  });
  expect(bumpedReq.ok()).toBeTruthy();

  // ---- Step 7: impact flags stale; approve the drafted correction. ----
  await openDocument(page, "CRM PRD");
  await expect(editorBody).toContainText("Onboarding improvements");
  await page.getByRole("button", { name: /check for updates/i }).click();
  const updates = page.getByRole("region", { name: /document updates/i });
  await expect(updates).toBeVisible({ timeout: 15_000 });
  await expect(updates).toContainText(/SSO login/);
  // Strict: the header count must show the stale requirement (a bare
  // /stale/i would also match "(0 stale)").
  await expect(updates).toContainText("(1 stale)");

  const blocksBefore = await getBlocks();
  const problemBlockBefore = blocksBefore.find((b) => blockText(b).includes("Problem"));
  expect(problemBlockBefore).toBeTruthy();
  const problemJsonBefore = JSON.stringify(problemBlockBefore);

  await updates.getByRole("button", { name: /draft corrections/i }).click({ timeout: 15_000 });
  await expect(aiPanel).toBeVisible({ timeout: 30_000 });
  await expect(aiPanel).toContainText(/change/i);
  const revisionBeforeAccept = (await (
    await request.get(`${api}/documents/${docId}`, { headers })
  ).json()) as { currentRevision: number };
  await aiPanel.getByRole("button", { name: /accept suggestion/i }).click();
  await expect
    .poll(
      async () => {
        const res = await request.get(`${api}/documents/${docId}`, { headers });
        const body = (await res.json()) as { currentRevision: number };
        return body.currentRevision;
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(revisionBeforeAccept.currentRevision);

  // Unrelated content preserved byte-identically through the approval.
  const blocksAfter = await getBlocks();
  const problemBlockAfter = blocksAfter.find((b) => blockText(b).includes("Problem"));
  expect(problemBlockAfter).toBeTruthy();
  expect(JSON.stringify(problemBlockAfter)).toBe(problemJsonBefore);

  // ---- Step 8: export Markdown + DOCX (real downloads). ----
  const formatSelect = page.getByLabel(/export format/i);
  await formatSelect.selectOption("markdown");
  const mdPromise = page.waitForEvent("download", { timeout: 30_000 });
  await page.getByRole("button", { name: /^export$/i }).click();
  const mdDownload = await mdPromise;
  expect(mdDownload.suggestedFilename()).toMatch(/\.md$/);
  const mdPath = await mdDownload.path();
  expect(mdPath).toBeTruthy();
  const mdText = readFileSync(mdPath!, "utf-8");
  expect(mdText).toContain("Problem");
  expect(mdText).toContain("Rewritten selection");

  await formatSelect.selectOption("docx");
  const docxPromise = page.waitForEvent("download", { timeout: 30_000 });
  await page.getByRole("button", { name: /^export$/i }).click();
  const docxDownload = await docxPromise;
  expect(docxDownload.suggestedFilename()).toMatch(/\.docx$/);
  const docxPath = await docxDownload.path();
  expect(docxPath).toBeTruthy();
  const docxBytes = readFileSync(docxPath!);
  expect(docxBytes[0]).toBe(0x50); // "PK" zip magic
  expect(docxBytes[1]).toBe(0x4b);

  // ---- Step 9: restore the template revision (new revision created). ----
  const revisionsBeforeRestore = await getRevisionCount();
  await page.getByRole("button", { name: /^history$/i }).click();
  await expect(page.getByRole("dialog", { name: /document history/i })).toBeVisible({
    timeout: 15_000,
  });
  // "Version 1 ·" (with separator) — bare "Version 1" would also match
  // "Version 10" rows in this many-revision document.
  await page
    .locator("li", { hasText: "Version 1 ·" })
    .first()
    .getByRole("button", { name: /restore/i })
    .click({ timeout: 15_000 });
  await expect(editorBody).toContainText("Problem", { timeout: 30_000 });
  await expect(editorBody).not.toContainText("Onboarding improvements", { timeout: 30_000 });
  await expect
    .poll(async () => getRevisionCount(), { timeout: 20_000 })
    .toBeGreaterThan(revisionsBeforeRestore);

  // ---- Step 10: outsider access denied, no content exposed. ----
  const outsiderCtx = await pwRequest.newContext();
  const outSignup = await outsiderCtx.post(`${api}/auth/sign-up/email`, {
    headers: { Origin: "http://localhost:4000" },
    data: {
      name: "Outsider",
      email: `crm-outsider-${stamp}@example.com`,
      password: "TestPass123!",
    },
  });
  expect(outSignup.ok()).toBeTruthy();
  // The isolated context's own cookie jar carries the outsider session;
  // a manual Cookie header on top of it does not authenticate reliably.
  const denied = await outsiderCtx.get(`${api}/documents/${docId}`);
  expect(denied.status()).toBe(404);
  const deniedText = await denied.text();
  expect(deniedText).not.toContain("CRM PRD");
  const deniedVersions = await outsiderCtx.get(`${api}/artifacts/${docId}/versions`);
  expect(deniedVersions.status()).toBe(404);
  await outsiderCtx.dispose();
});

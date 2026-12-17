import { expect, test, type Page, type APIRequestContext } from "@playwright/test";

/**
 * 3.4.9–3.4.12: Product Brain references, citations/evidence, embedded
 * artifacts, and version naming/compare in the document editor.
 * Seeds via API, drives the real editor UI (prompt-based pickers).
 */

/** Fill a controlled input, retrying past the hydration race that resets
 * pre-hydration fills (seen flakily on this machine). */
async function fillSettled(
  page: Page,
  locator: ReturnType<Page["getByLabel"]>,
  value: string,
): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await locator.fill(value);
    try {
      await expect(locator).toHaveValue(value, { timeout: 5_000 });
      return;
    } catch {
      // Value was reset before hydration settled; refill.
    }
  }
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
  void page;
}

async function setupProject(
  page: Page,
  stamp: number,
  workspaceName: string,
): Promise<{ projectId: string; headers: Record<string, string> }> {
  const email = `brainhist-${stamp}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await fillSettled(page, page.getByLabel(/name/i), "Brain History User");
  await fillSettled(page, page.getByLabel(/email/i), email);
  await fillSettled(page, page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page, page.getByLabel(/new workspace name/i), workspaceName);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(workspaceName, "i") }).click();
  await fillSettled(page, page.getByLabel(/new project name/i), "BrainHist Project");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("BrainHist Project").first()).toBeVisible({ timeout: 15_000 });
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
  await expect(page.locator(".tiptap.document-body")).toBeVisible({ timeout: 30_000 });
}

function docContent(blockText: string, extra: unknown[] = []): string {
  return JSON.stringify({
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: { id: "p-main" },
        content: [{ type: "text", text: blockText }],
      },
      ...extra,
    ],
  });
}

async function seedDocument(
  request: APIRequestContext,
  headers: Record<string, string>,
  projectId: string,
  title: string,
  content: string,
): Promise<string> {
  const created = await request.post(
    `http://localhost:4000/api/v1/projects/${projectId}/documents`,
    { headers, data: { documentType: "CUSTOM", title, content } },
  );
  expect(created.ok()).toBeTruthy();
  return (await created.json()).artifactId as string;
}

function dialogAnswers(page: Page, answers: string[]): void {
  page.on("dialog", async (dialog) => {
    await dialog.accept(answers.shift() ?? "");
  });
}

test("3.4.9: link entity inserts a chip, click opens the entity, reload persists", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now() + 100;
  const { projectId, headers } = await setupProject(page, stamp, "Brain949 WS");
  const api = `http://localhost:4000/api/v1`;

  const entityRes = await request.post(`${api}/projects/${projectId}/entities`, {
    headers,
    data: {
      type: "REQUIREMENT",
      title: "Login via SSO",
      payload: { statement: "Users sign in with company SSO", priority: "MUST" },
    },
  });
  expect(entityRes.ok()).toBeTruthy();

  await seedDocument(request, headers, projectId, "Brain Doc", docContent("Brain links:"));
  await openDocument(page, "Brain Doc");

  dialogAnswers(page, ["SSO", "1"]);
  const saved = page.waitForResponse(
    (res) => res.url().includes("/documents/") && res.request().method() === "PATCH",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /link entity/i }).click();
  await expect(page.locator("[data-reference-chip]")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-reference-chip]")).toContainText("Login via SSO");
  await saved;

  // Clicking the chip opens the entity tab (title appears outside the chip).
  await page.locator("[data-reference-chip]").click();
  await expect
    .poll(() => page.getByText("Login via SSO", { exact: true }).count(), {
      timeout: 15_000,
    })
    .toBeGreaterThanOrEqual(2);

  await openDocument(page, "Brain Doc");
  await expect(page.locator("[data-reference-chip]")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-reference-chip]")).toContainText("Login via SSO");
});

test("3.4.10: insert citation from knowledge search, evidence sidebar shows supported, reload persists", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now() + 200;
  const { projectId, headers } = await setupProject(page, stamp, "Evidence WS");
  const api = `http://localhost:4000/api/v1`;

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

  await seedDocument(request, headers, projectId, "Evidence Doc", docContent("Claims:"));
  await openDocument(page, "Evidence Doc");

  dialogAnswers(page, ["latency", "1"]);
  const saved = page.waitForResponse(
    (res) => res.url().includes("/documents/") && res.request().method() === "PATCH",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /insert citation/i }).click();
  await expect(page.locator(".doc-citation-chip")).toBeVisible({ timeout: 15_000 });
  await saved;

  await page.getByRole("button", { name: /^evidence$/i }).click();
  const evidence = page.getByRole("region", { name: /^evidence$/i });
  await expect(evidence).toBeVisible({ timeout: 15_000 });
  await expect(evidence).toContainText(/supported/i);

  await openDocument(page, "Evidence Doc");
  await expect(page.locator(".doc-citation-chip")).toBeVisible({ timeout: 15_000 });
});

test("3.4.11: pinned embed shows Update available after source bump; click opens the artifact", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now() + 300;
  const { projectId, headers } = await setupProject(page, stamp, "Embed WS");
  const api = `http://localhost:4000/api/v1`;

  const sourceId = await seedDocument(
    request,
    headers,
    projectId,
    "Embed Source",
    docContent("Source v1"),
  );
  await seedDocument(
    request,
    headers,
    projectId,
    "Embed Host",
    docContent("Embeds:", [
      {
        type: "embeddedArtifact",
        attrs: { id: "emb-1", artifactId: sourceId, pinnedVersion: 1, label: "Embed Source" },
      },
    ]),
  );
  const bumped = await request.patch(`${api}/documents/${sourceId}`, {
    headers,
    data: { content: docContent("Source v2"), expectedVersion: 1 },
  });
  expect(bumped.ok()).toBeTruthy();

  await openDocument(page, "Embed Host");
  const chip = page.locator("[data-embed-chip]");
  await expect(chip).toBeVisible({ timeout: 15_000 });
  await expect(chip).toContainText("Embed Source");
  await expect(page.locator(".doc-embed-badge")).toBeVisible({ timeout: 30_000 });

  await chip.click();
  // Both editors stay mounted across tabs; target the one holding v2 text.
  await expect(page.locator(".tiptap.document-body", { hasText: "Source v2" }).first()).toBeVisible(
    { timeout: 30_000 },
  );
});

test("3.4.12: name a version, compare shows the modified block, restore returns content", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now() + 400;
  const { projectId, headers } = await setupProject(page, stamp, "History WS");
  const api = `http://localhost:4000/api/v1`;

  const docId = await seedDocument(
    request,
    headers,
    projectId,
    "Versioned Doc",
    docContent("Alpha body"),
  );
  const bumped = await request.patch(`${api}/documents/${docId}`, {
    headers,
    data: { content: docContent("Beta body"), expectedVersion: 1 },
  });
  expect(bumped.ok()).toBeTruthy();

  await openDocument(page, "Versioned Doc");
  await expect(page.locator(".tiptap.document-body")).toContainText("Beta body");

  await page.getByRole("button", { name: /^history$/i }).click();
  await expect(page.getByRole("dialog", { name: /document history/i })).toBeVisible({
    timeout: 15_000,
  });
  const v1Row = page.locator("li", { hasText: "Version 1" }).first();
  await expect(v1Row).toBeVisible();

  dialogAnswers(page, ["Kickoff draft", ""]);
  await v1Row.getByRole("button", { name: /name/i }).click();
  await expect(page.getByText("Kickoff draft")).toBeVisible({ timeout: 15_000 });

  await v1Row.getByRole("button", { name: /compare/i }).click();
  await expect(page.getByText(/modified/i).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Alpha body/).first()).toBeVisible();
  await expect(page.getByText(/Beta body/).first()).toBeVisible();

  await page.getByRole("button", { name: /^close$/i }).click();
  await page.getByRole("button", { name: /^history$/i }).click();
  await expect(page.getByText("Kickoff draft")).toBeVisible({ timeout: 15_000 });

  await page
    .locator("li", { hasText: "Version 1" })
    .first()
    .getByRole("button", { name: /restore/i })
    .click();
  await expect(page.locator(".tiptap.document-body")).toContainText("Alpha body", {
    timeout: 30_000,
  });
});

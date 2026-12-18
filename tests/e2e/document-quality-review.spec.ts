import { expect, test, type Page, type APIRequestContext } from "@playwright/test";

/**
 * 3.4.13–3.4.16: AI diff/review (partial accept + inline tint), Living
 * Documents impact, Quality Intelligence findings, Comments & Review.
 * Seeds via API, drives the real editor UI.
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
  const email = `qualrev-${stamp}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await fillSettled(page.getByLabel(/name/i), "Quality Review User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), workspaceName);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(workspaceName, "i") }).click();
  await fillSettled(page.getByLabel(/new project name/i), "QualRev Project");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("QualRev Project").first()).toBeVisible({ timeout: 15_000 });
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

async function seedDocument(
  request: APIRequestContext,
  headers: Record<string, string>,
  projectId: string,
  title: string,
  content: string,
  documentType = "CUSTOM",
): Promise<string> {
  const created = await request.post(
    `http://localhost:4000/api/v1/projects/${projectId}/documents`,
    { headers, data: { documentType, title, content } },
  );
  expect(created.ok()).toBeTruthy();
  return (await created.json()).artifactId as string;
}

function docJson(content: unknown[]): string {
  return JSON.stringify({ type: "doc", content });
}

/** Select a paragraph and wait for the selection BubbleMenu ("Ask AI about
 * selection"). Home/Shift+End usually works; fall back to select-all (the
 * fake provider anchors its op to the first selected block id). */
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
      // Bubble never appeared; retry with select-all below.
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

test("3.4.13: suggestion tints the block inline, side-by-side compares, Accept selected applies, history records it", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now() + 500;
  const { projectId, headers } = await setupProject(page, stamp, "Review WS");

  await seedDocument(
    request,
    headers,
    projectId,
    "Review Doc",
    docJson([
      {
        type: "paragraph",
        attrs: { id: "p-1" },
        content: [{ type: "text", text: "Original paragraph." }],
      },
      {
        type: "paragraph",
        attrs: { id: "p-2" },
        content: [{ type: "text", text: "Keep me unchanged." }],
      },
    ]),
  );
  await openDocument(page, "Review Doc");
  const editorBody = page.locator(".tiptap.document-body");

  await openBubbleFor(page, editorBody, "Original paragraph.");
  await page.getByRole("button", { name: /ask ai about selection/i }).click();

  const panel = page.getByLabel(/ai edit suggestion/i);
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByLabel(/edited suggestion text 1/i)).toHaveValue(/Rewritten selection/, {
    timeout: 60_000,
  });

  // Inline tint on the targeted block (PM decoration) + side-by-side compare.
  await expect(page.locator(".doc-ai-modified").first()).toBeVisible({ timeout: 15_000 });
  await panel.getByRole("button", { name: /compare side by side/i }).click();
  const compare = page.getByLabel(/side by side comparison/i);
  await expect(compare).toBeVisible({ timeout: 15_000 });
  await expect(compare).toContainText(/Original paragraph/);
  await expect(compare).toContainText(/Rewritten selection/);

  // Unchecking the only change disables partial accept; re-checking enables it.
  const acceptSelected = panel.getByRole("button", { name: /accept selected/i });
  await panel.getByLabel(/accept change 1/i).uncheck();
  await expect(acceptSelected).toBeDisabled();
  await panel.getByLabel(/accept change 1/i).check();
  await acceptSelected.click();

  await expect(editorBody).toContainText("Rewritten selection", { timeout: 20_000 });
  await expect(editorBody).toContainText("Keep me unchanged.");
  await expect(editorBody).not.toContainText("Original paragraph.");

  // Review history records the application.
  await page.getByRole("button", { name: /^ask ai$/i }).click();
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await panel.getByRole("button", { name: /review history/i }).click();
  await expect(panel).toContainText(/APPLIED/, { timeout: 15_000 });
});

test("3.4.14: changed requirement flags the linked section; Draft corrections stages a suggestion", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now() + 600;
  const { projectId, headers } = await setupProject(page, stamp, "Living WS");
  const api = `http://localhost:4000/api/v1`;

  const entityRes = await request.post(`${api}/projects/${projectId}/entities`, {
    headers,
    data: {
      type: "REQUIREMENT",
      title: "Google and Microsoft login",
      payload: { statement: "Support Google and Microsoft login", priority: "MUST" },
    },
  });
  expect(entityRes.ok()).toBeTruthy();
  const entityId = (await entityRes.json()).id as string;

  await seedDocument(
    request,
    headers,
    projectId,
    "Living Doc",
    docJson([
      {
        type: "paragraph",
        attrs: { id: "p-1" },
        content: [{ type: "text", text: "Auth section:" }],
      },
      {
        type: "reference",
        attrs: { id: "ref-login", entityId, label: "Google and Microsoft login" },
      },
    ]),
    "PRD",
  );

  const bumped = await request.patch(`${api}/entities/${entityId}`, {
    headers,
    data: {
      payload: { statement: "Support Microsoft login only", priority: "MUST" },
      expectedVersion: 1,
    },
  });
  expect(bumped.ok()).toBeTruthy();

  await openDocument(page, "Living Doc");
  await page.getByRole("button", { name: /check for updates/i }).click();
  const updates = page.getByRole("region", { name: /document updates/i });
  await expect(updates).toBeVisible({ timeout: 15_000 });
  await expect(updates).toContainText(/Google and Microsoft login/);
  await expect(updates).toContainText(/stale/i);

  await updates.getByRole("button", { name: /draft corrections/i }).click();
  const panel = page.getByLabel(/ai edit suggestion/i);
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel).toContainText(/change/i);
});

test("3.4.15: quality panel lists seeded findings; resolving persists across reload", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now() + 700;
  const { projectId, headers } = await setupProject(page, stamp, "Quality WS");

  await seedDocument(
    request,
    headers,
    projectId,
    "Defective Doc",
    docJson([
      {
        type: "heading",
        attrs: { id: "h-1", level: 2 },
        content: [{ type: "text", text: "Overview" }],
      },
      {
        type: "paragraph",
        attrs: { id: "p-stat" },
        content: [{ type: "text", text: "Checkout latency is 240ms for 95% of users soon." }],
      },
    ]),
    "PRD",
  );
  await openDocument(page, "Defective Doc");

  await page.getByRole("button", { name: /^quality$/i }).click();
  const quality = page.getByRole("region", { name: /document quality/i });
  await expect(quality).toBeVisible({ timeout: 15_000 });
  await quality.getByRole("button", { name: /run quality check/i }).click();
  await expect(quality).toContainText(/COMPLETENESS/i, { timeout: 30_000 });
  await expect(quality).toContainText(/EVIDENCE/i);
  await expect(quality).toContainText(/TRACEABILITY/i);

  const firstCheckbox = quality
    .locator('input[type="checkbox"][aria-label^="Resolve finding"]')
    .first();
  await expect(firstCheckbox).toBeVisible();
  const findingLabel = await firstCheckbox.getAttribute("aria-label");
  expect(findingLabel).toBeTruthy();
  // Controlled checkbox: state flips when the PATCH round-trips, so click
  // then poll rather than check()'s instant postcondition.
  await firstCheckbox.click();
  await expect.poll(async () => firstCheckbox.isChecked(), { timeout: 15_000 }).toBe(true);

  await openDocument(page, "Defective Doc");
  await page.getByRole("button", { name: /^quality$/i }).click();
  const qualityAgain = page.getByRole("region", { name: /document quality/i });
  await expect(qualityAgain).toBeVisible({ timeout: 15_000 });
  await expect(
    qualityAgain.locator(`input[type="checkbox"][aria-label="${findingLabel}"]`),
  ).toBeChecked({ timeout: 15_000 });
});

test("3.4.16: comment on selection, reply, resolve, persists after reload", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now() + 800;
  const { projectId, headers } = await setupProject(page, stamp, "Comments WS");

  await seedDocument(
    request,
    headers,
    projectId,
    "Comment Doc",
    docJson([
      {
        type: "paragraph",
        attrs: { id: "p-1" },
        content: [{ type: "text", text: "Review me carefully." }],
      },
    ]),
  );
  await openDocument(page, "Comment Doc");
  const editorBody = page.locator(".tiptap.document-body");

  await editorBody.getByText("Review me carefully.").click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");

  await page.getByRole("button", { name: /^comments/i }).click();
  const panel = page.getByRole("region", { name: /document comments/i });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await panel.getByLabel(/new comment/i).fill("Please review this claim @alice");
  await panel.getByRole("button", { name: /comment on selection/i }).click();
  await expect(panel).toContainText(/Please review this claim/, { timeout: 15_000 });

  const replyInput = panel.getByLabel(/reply to comment/i).first();
  await replyInput.fill("Checking it now");
  await panel.getByRole("button", { name: /^reply$/i }).click();
  await expect(panel).toContainText(/Checking it now/, { timeout: 15_000 });

  await panel
    .getByRole("button", { name: /^resolve$/i })
    .first()
    .click();
  await expect(panel).toContainText(/resolved/i, { timeout: 15_000 });

  await openDocument(page, "Comment Doc");
  await expect(page.getByRole("button", { name: /comments \(2\)/i })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("button", { name: /^comments/i }).click();
  const panelAgain = page.getByRole("region", { name: /document comments/i });
  await expect(panelAgain).toContainText(/Please review this claim/);
  await expect(panelAgain).toContainText(/Checking it now/);
});

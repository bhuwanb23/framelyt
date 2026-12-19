import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(
  page: Page,
): Promise<{ projectId: string; workspaceId: string; headers: Record<string, string> }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel(/name/i).first().fill(`Health Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`health-${tag}@test.io`);
  await page
    .getByLabel(/password/i)
    .first()
    .fill("TestPass123!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const ws = (await (
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Health WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Health Project ${tag}`, slug: `health-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id, headers };
}

/**
 * 3.6.22 blueprint §26 — Healthcare Appointment Platform, steps 1–11.
 * Steps 1–2 combine through the generate dialog (creation lands the
 * generated diagram as revision 1 with assumptions surfaced), which
 * is the product's actual creation path for AI-first flows.
 */
test("3.6.22: healthcare appointment scenario steps 1-11", async ({ page, request }) => {
  test.setTimeout(900_000);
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

  // Steps 1–2: create + generate the booking flow.
  await page.getByLabel("Generate with AI").click();
  const genDialog = page.getByLabel("Generate diagram with AI");
  await expect(genDialog).toBeVisible({ timeout: 10_000 });
  await genDialog.getByLabel("Diagram prompt").fill("Generate a patient appointment-booking flow.");
  await genDialog.getByLabel("Generated canvas title").fill("Healthcare Appointment Booking");
  await genDialog.getByRole("button", { name: "Generate preview" }).click();
  await expect(genDialog.getByLabel("Generation assumptions")).toBeVisible({ timeout: 20_000 });
  await genDialog.getByRole("button", { name: "Create generated diagram" }).click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/Element node/)).toHaveCount(6, { timeout: 15_000 });

  const canvases = (await (
    await request.get(`${API}/projects/${projectId}/canvases`, { headers })
  ).json()) as Array<{ id: string; title: string }>;
  const canvasId = canvases.find((c) => c.title === "Healthcare Appointment Booking")!.id;

  // Step 3: modify — add rescheduling via AI edit (preview → apply).
  await page.getByRole("button", { name: "Open AI edit panel" }).click();
  const aiPanel = page.getByLabel("AI canvas editing");
  await expect(aiPanel).toBeVisible({ timeout: 10_000 });
  await aiPanel.getByLabel("AI edit prompt").fill("Add appointment rescheduling");
  await aiPanel.getByRole("button", { name: "Preview AI edit" }).click();
  await expect(aiPanel.getByLabel("Proposed operations")).toBeVisible({ timeout: 20_000 });
  await aiPanel.getByRole("button", { name: "Apply AI changes" }).click();
  await expect(page.getByLabel(/Element node/)).toHaveCount(7, { timeout: 20_000 });
  await expect(page.getByLabel("Structured diagram").getByText("AI-added step")).toBeVisible({
    timeout: 15_000,
  });

  // Step 4: link the new node to the canonical requirement (pinned).
  // Fit first so the appended node is inside the viewport for a real click.
  await page.getByLabel("Fit to content").click();
  await page.waitForTimeout(400);
  const addedNode = page.getByLabel(/Element node/).last();
  const addedBox = await addedNode.boundingBox();
  if (!addedBox) throw new Error("added node has no bounding box");
  await page.mouse.click(addedBox.x + addedBox.width / 2, addedBox.y + addedBox.height / 2);
  await page.getByLabel("Product Brain entity").selectOption(entityId);
  await page.getByLabel("Link mode").selectOption("PINNED");
  await page.getByRole("button", { name: "Link entity" }).click({ timeout: 20_000 });
  // Wait for the link autosave (revision 3) so the reload below reads it.
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /Saved revision 3/ })
      .first(),
  ).toBeVisible({ timeout: 20_000 });

  // Step 5: the requirement changes — the pinned reference goes stale.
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
  const staleBar = page.locator('div[aria-label="Stale links"]');
  await expect(staleBar).toBeVisible({ timeout: 30_000 });

  // Step 6: approve the suggested correction (AI refresh preview → apply).
  await page.getByRole("button", { name: "Review stale links" }).click();
  await expect(aiPanel).toBeVisible({ timeout: 15_000 });
  await aiPanel.getByRole("button", { name: "Preview stale correction" }).click();
  await expect(aiPanel.getByLabel("Proposed operations")).toBeVisible({ timeout: 20_000 });
  await aiPanel.getByRole("button", { name: "Apply AI changes" }).click();
  await expect(page.getByText(/Updated step \(fake ?AI refresh\)/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('div[aria-label="Stale links"]')).toHaveCount(0, { timeout: 20_000 });

  // Step 7: convert the flow into a document draft.
  await page.getByRole("button", { name: "Open conversion" }).click();
  const convertDialog = page.getByLabel("Convert canvas to document");
  await expect(convertDialog).toBeVisible({ timeout: 10_000 });
  await convertDialog.getByRole("button", { name: "Preview conversion" }).click();
  await expect(convertDialog.getByLabel("Conversion preview")).toContainText(
    "Converted from the selected canvas elements.",
    { timeout: 20_000 },
  );
  await convertDialog.getByRole("button", { name: "Create converted document" }).click();
  await expect
    .poll(
      async () => {
        const res = await request.get(`${API}/projects/${projectId}/documents`, { headers });
        const rows = (await res.json()) as Array<{ title: string }>;
        return rows.some((row) => row.title === "Converted draft (fake AI)");
      },
      { timeout: 20_000 },
    )
    .toBe(true);

  // Step 8: embed the diagram in the converted PRD draft.
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText("Converted draft (fake AI)").first().click();
  const body = page.locator(".tiptap.document-body");
  await expect(body).toBeVisible({ timeout: 30_000 });
  await body.click();
  await page.getByRole("button", { name: "Insert canvas embed" }).click();
  const embedDialog = page.getByRole("dialog", { name: "Insert canvas embed" });
  await expect(embedDialog).toBeVisible({ timeout: 10_000 });
  await embedDialog.getByLabel("Canvas to embed").selectOption(canvasId);
  await embedDialog.getByRole("button", { name: "Insert embed" }).click();
  await expect(page.locator("[data-embed-chip] svg")).toBeVisible({ timeout: 30_000 });

  // Step 9: export SVG + PDF from the canvas.
  await explorer.getByText("Healthcare Appointment Booking").first().click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  const exportOnce = async (label: RegExp) => {
    await page.getByRole("button", { name: "Export canvas" }).click();
    const dialog = page.getByRole("dialog", { name: "Export canvas" });
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await dialog.getByLabel(label).check();
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30_000 }),
      dialog.getByRole("button", { name: "Download" }).click(),
    ]);
    return download;
  };
  const svgDownload = await exportOnce(/SVG \(vector\)/);
  expect(svgDownload.suggestedFilename()).toContain(".svg");
  const pdfDownload = await exportOnce(/PDF/);
  const pdfBytes = await readFile(await pdfDownload.path());
  expect(pdfBytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");

  // Step 10: restore the original generated revision (copy-forward).
  await page.getByRole("button", { name: "Open canvas history" }).click();
  const history = page.getByRole("complementary", { name: "Canvas history" });
  await expect(history).toBeVisible({ timeout: 10_000 });
  await history.locator("li", { hasText: "v1" }).getByRole("button", { name: "Restore" }).click();
  await expect(page.getByLabel("Structured diagram").getByText("AI-added step")).toHaveCount(0, {
    timeout: 25_000,
  });
  await expect(page.getByLabel(/Element node/)).toHaveCount(6, { timeout: 20_000 });

  // Step 11: security — anonymous 401, outsider 404, no content exposed.
  const anon = await request.get(`${API}/canvases/${canvasId}`, {
    headers: { "Content-Type": "application/json" },
  });
  expect(anon.status()).toBe(401);

  const browser = page.context().browser();
  expect(browser).not.toBeNull();
  const outsiderContext = await browser!.newContext();
  const outsiderPage = await outsiderContext.newPage();
  const tag2 = uniq();
  await outsiderPage.goto(`${WEB}/login`);
  await outsiderPage.getByRole("button", { name: "Create an account" }).click();
  await outsiderPage.getByLabel(/name/i).first().fill(`Outsider ${tag2}`);
  await outsiderPage.getByLabel(/email/i).first().fill(`outsider-${tag2}@test.io`);
  await outsiderPage
    .getByLabel(/password/i)
    .first()
    .fill("TestPass123!");
  await outsiderPage.getByRole("button", { name: "Create account" }).click();
  await expect(outsiderPage).toHaveURL(/\/workspace/, { timeout: 20_000 });
  const outsiderCookies = await outsiderContext.cookies("http://localhost:4000");
  const outsiderHeaders = {
    Cookie: outsiderCookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const outsiderRes = await outsiderPage.request.get(`${API}/canvases/${canvasId}`, {
    headers: outsiderHeaders,
  });
  expect(outsiderRes.status()).toBe(404);
  const outsiderText = await outsiderRes.text();
  expect(outsiderText).not.toContain("Healthcare Appointment Booking");
  await outsiderContext.close();
});

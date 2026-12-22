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
  await page.getByLabel(/name/i).first().fill(`Export Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`export-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Exp WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Exp Project ${tag}`, slug: `exp-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id, headers };
}

const flowDoc = {
  schemaVersion: 1,
  elements: [
    {
      id: "n-1",
      type: "node",
      position: { x: 40, y: 60 },
      content: { label: "Pick a doctor", nodeKind: "START" },
    },
    {
      id: "n-2",
      type: "node",
      position: { x: 340, y: 60 },
      content: { label: "Pay & confirm", nodeKind: "END" },
    },
  ],
  connections: [
    {
      id: "c-1",
      fromElementId: "n-1",
      toElementId: "n-2",
      kind: "CURVED",
      style: "SOLID",
      startArrow: "NONE",
      endArrow: "ARROW",
    },
  ],
};

test("3.6.18: export SVG/PNG/PDF/JSON downloads carry real content", async ({ page, request }) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId, headers } = await setupProject(page);
  const created = await request.post(`${API}/projects/${projectId}/canvases`, {
    headers,
    data: { title: "Exportable Flow", canvasType: "USER_FLOW", document: flowDoc },
  });
  expect(created.ok()).toBeTruthy();

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText("Exportable Flow").first().click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });

  const openExport = async (formatLabel: RegExp) => {
    await page.getByRole("button", { name: "Export canvas" }).click();
    const dialog = page.getByRole("dialog", { name: "Export canvas" });
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await dialog.getByLabel(formatLabel).check();
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30_000 }),
      dialog.getByRole("button", { name: "Download" }).click(),
    ]);
    return download;
  };

  // SVG: escaped labels, slugged filename.
  const svgDownload = await openExport(/SVG \(vector\)/);
  expect(svgDownload.suggestedFilename()).toBe("exportable-flow.svg");
  const svgText = await readFile(await svgDownload.path(), "utf8");
  expect(svgText).toContain("<svg");
  expect(svgText).toContain("Pick a doctor");
  expect(svgText).toContain("Pay &amp; confirm");

  // PDF: real bytes.
  const pdfDownload = await openExport(/PDF/);
  expect(pdfDownload.suggestedFilename()).toBe("exportable-flow.pdf");
  const pdfBytes = await readFile(await pdfDownload.path());
  expect(pdfBytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");

  // PNG: client-rasterized from the SVG.
  const pngDownload = await openExport(/PNG \(rasterized\)/);
  expect(pngDownload.suggestedFilename()).toBe("exportable-flow.png");
  const pngBytes = await readFile(await pngDownload.path());
  expect([0x89, 0x50, 0x4e, 0x47]).toEqual([...pngBytes.subarray(0, 4)]);

  // JSON: the document itself.
  const jsonDownload = await openExport(/JSON \(document\)/);
  const jsonText = await readFile(await jsonDownload.path(), "utf8");
  const parsed = JSON.parse(jsonText) as { elements: unknown[] };
  expect(parsed.elements).toHaveLength(2);
});

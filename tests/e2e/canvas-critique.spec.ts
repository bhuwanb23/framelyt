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
  await page.getByLabel(/name/i).first().fill(`Critique Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`critique-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Crit WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Crit Project ${tag}`, slug: `crit-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id, headers };
}

// Start -> End connected, plus an orphan node for a deterministic finding.
const flowDoc = {
  schemaVersion: 1,
  elements: [
    {
      id: "n-1",
      type: "node",
      position: { x: 40, y: 60 },
      content: { label: "Start booking", nodeKind: "START" },
    },
    {
      id: "n-2",
      type: "node",
      position: { x: 340, y: 60 },
      content: { label: "Confirm booking", nodeKind: "END" },
    },
    {
      id: "n-3",
      type: "node",
      position: { x: 200, y: 320 },
      content: { label: "Forgotten step", nodeKind: "PROCESS" },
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

test("3.6.19: critique merges deterministic + AI findings; resolve sticks; Draft-fix seeds AI edit", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId, headers } = await setupProject(page);
  const created = await request.post(`${API}/projects/${projectId}/canvases`, {
    headers,
    data: { title: "Critiqued Flow", canvasType: "USER_FLOW", document: flowDoc },
  });
  expect(created.ok()).toBeTruthy();
  const canvasId = ((await created.json()) as { id: string }).id;

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText("Critiqued Flow").first().click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Run AI critique" }).click();
  const panel = page.getByRole("complementary", { name: "Canvas critique" });
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(panel).toContainText("No critique yet for this canvas.");

  await panel.getByRole("button", { name: "Run critique" }).click();
  // AI findings from the test provider (payment-failure recovery).
  await expect(panel).toContainText(/Payment failure recovery/, { timeout: 30_000 });
  // Deterministic diagram check (disconnected orphan) also present.
  await expect(panel).toContainText(/Diagram check/);
  await expect(panel).toContainText(/candidates to investigate/);
  await expect(panel).toContainText(/finding\(s\)/);

  // Resolve the first finding; it stays resolved after panel reopen.
  const firstBox = panel.getByRole("checkbox", { name: /Mark finding resolved/ }).first();
  await firstBox.check();
  await expect(firstBox).toBeChecked({ timeout: 15_000 });
  await panel.getByRole("button", { name: "Close critique panel" }).click();
  await page.getByRole("button", { name: "Run AI critique" }).click();
  await expect(panel.getByRole("checkbox", { name: /Mark finding resolved/ }).first()).toBeChecked({
    timeout: 20_000,
  });

  // Draft-fix on an open finding seeds the AI panel prompt (no auto-apply).
  const draftButtons = panel.getByRole("button", { name: "Draft fix with AI" });
  await draftButtons.first().click();
  const aiPanel = page.getByLabel("AI canvas editing");
  await expect(aiPanel).toBeVisible({ timeout: 15_000 });
  await expect(aiPanel.getByLabel("AI edit prompt")).toHaveValue(/critique finding/);

  // Server truth: a persisted report with resolved state.
  const report = (await (
    await request.get(`${API}/canvases/${canvasId}/critique`, { headers })
  ).json()) as { findings: Array<{ source: string; resolved: boolean }> } | null;
  expect(report).not.toBeNull();
  expect(report!.findings.some((f) => f.source === "AI")).toBe(true);
  expect(report!.findings.some((f) => f.source === "DETERMINISTIC")).toBe(true);
  expect(report!.findings.some((f) => f.resolved)).toBe(true);
});

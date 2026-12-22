import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(
  page: Page,
): Promise<{ projectId: string; workspaceId: string; headers: Record<string, string> }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`History Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`history-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Hist WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Hist Project ${tag}`, slug: `hist-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id, headers };
}

function flowDoc(labels: string[]) {
  return {
    schemaVersion: 1,
    elements: labels.map((label, i) => ({
      id: `n-${i + 1}`,
      type: "node",
      position: { x: 40 + i * 220, y: 60 },
      content: {
        label,
        nodeKind: i === 0 ? "START" : i === labels.length - 1 ? "END" : "PROCESS",
      },
    })),
    connections: labels.slice(1).map((_, i) => ({
      id: `c-${i + 1}`,
      fromElementId: `n-${i + 1}`,
      toElementId: `n-${i + 2}`,
      kind: "CURVED",
      style: "SOLID",
      startArrow: "NONE",
      endArrow: "ARROW",
    })),
  };
}

test("3.6.15: named snapshots, copy-forward restore, compare, and branch", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId, headers } = await setupProject(page);

  const created = (await (
    await request.post(`${API}/projects/${projectId}/canvases`, {
      headers,
      data: {
        title: "Versioned Flow",
        canvasType: "USER_FLOW",
        document: flowDoc(["Start", "End"]),
      },
    })
  ).json()) as { id: string; currentRevision: number };
  const saved = await request.put(`${API}/canvases/${created.id}/revisions`, {
    headers,
    data: {
      expectedRevision: created.currentRevision,
      document: flowDoc(["Start", "Verify", "End"]),
    },
  });
  expect(saved.ok()).toBeTruthy();

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByText("Versioned Flow").first().click();
  await expect(page.getByLabel("Structured diagram").getByText("Verify")).toBeVisible({
    timeout: 20_000,
  });

  await page.getByRole("button", { name: "Open canvas history" }).click();
  const panel = page.getByRole("complementary", { name: "Canvas history" });
  await expect(panel).toBeVisible({ timeout: 10_000 });

  // Name v1 as a snapshot (prompt dialog auto-accepted).
  page.on("dialog", (dialog) => void dialog.accept("Baseline snapshot"));
  await panel.locator("li", { hasText: "v1" }).getByRole("button", { name: "Name" }).click();
  await expect(panel).toContainText("Baseline snapshot", { timeout: 15_000 });

  // Compare v1 -> v2 shows the added Verify step.
  await panel.getByLabel("Compare from version").selectOption("1");
  await panel.getByLabel("Compare to version").selectOption("2");
  await panel.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(panel).toContainText(/Added element: End/, { timeout: 15_000 });
  await expect(panel).toContainText(/Changed Verify/);

  // Restore v1: copy-forward — Verify disappears, history keeps both.
  await panel.locator("li", { hasText: "v1" }).getByRole("button", { name: "Restore" }).click();
  await expect(page.getByLabel("Structured diagram").getByText("Verify")).toHaveCount(0, {
    timeout: 20_000,
  });
  await expect(page.getByRole("status").filter({ hasText: /Saved revision/ })).toBeVisible({
    timeout: 20_000,
  });

  // Branch from the restored state and see it listed.
  await page.getByRole("button", { name: "Open canvas history" }).click();
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await panel.getByLabel("Branch name").fill("restored-variant");
  await panel.getByRole("button", { name: "Create branch" }).click();
  await expect(panel).toContainText("restored-variant", { timeout: 15_000 });

  // Server truth: restore landed as a new revision, branches recorded.
  const revisions = (await (
    await request.get(`${API}/canvases/${created.id}/revisions`, { headers })
  ).json()) as Array<{ version: number; label: string | null }>;
  expect(revisions.map((r) => r.version)).toEqual([1, 2, 3]);
  expect(revisions.some((r) => r.label === "Restored from v1")).toBe(true);
  const branches = (await (
    await request.get(`${API}/canvases/${created.id}/branches`, { headers })
  ).json()) as Array<{ branchName: string | null }>;
  expect(branches.map((b) => b.branchName)).toContain("restored-variant");
});

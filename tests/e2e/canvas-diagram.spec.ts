import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(page: Page): Promise<{
  projectId: string;
  workspaceId: string;
  headers: Record<string, string>;
}> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Diagram Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`diagram-${tag}@test.io`);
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
  const wsRes = await page.request.post(`${API}/workspaces`, {
    headers,
    data: { name: `Diagram WS ${tag}` },
  });
  expect(wsRes.ok()).toBeTruthy();
  const ws = (await wsRes.json()) as { id: string };
  const projRes = await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
    headers,
    data: { name: `Diagram Project ${tag}`, slug: `diagram-${tag}` },
  });
  expect(projRes.ok()).toBeTruthy();
  const project = (await projRes.json()) as { id: string };
  return { projectId: project.id, workspaceId: ws.id, headers };
}

function nodeEl(id: string, label: string, kind: string, x: number, y: number) {
  return {
    id,
    type: "node",
    position: { x, y },
    content: {
      label,
      nodeKind: kind,
      ports: [
        { id: "in", side: "LEFT" },
        { id: "out", side: "RIGHT" },
      ],
    },
  };
}

test("structured diagram: seed, warnings, port connect, edge label, layout, persistence", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId, headers } = await setupProject(page);

  const createdRes = await request.post(`${API}/projects/${projectId}/canvases`, {
    headers,
    data: { title: "Checkout Flow", canvasType: "FLOWCHART" },
  });
  expect(createdRes.ok()).toBeTruthy();
  const canvas = (await createdRes.json()) as { id: string; rendererType: string };
  expect(canvas.rendererType).toBe("STRUCTURED_SVG");

  const seed = {
    schemaVersion: 1,
    elements: [
      nodeEl("n-start", "Start", "START", 40, 40),
      nodeEl("n-review", "Review", "PROCESS", 40, 180),
      nodeEl("n-end", "End", "END", 40, 320),
    ],
    connections: [
      {
        id: "e-start-review",
        fromElementId: "n-start",
        toElementId: "n-review",
        fromPortId: "out",
        toPortId: "in",
        kind: "ELBOW",
        style: "SOLID",
        startArrow: "NONE",
        endArrow: "ARROW",
      },
    ],
  };
  const saved = await request.put(`${API}/canvases/${canvas.id}/revisions`, {
    headers,
    data: { expectedRevision: 1, document: seed },
  });
  expect(saved.ok()).toBeTruthy();

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await page
    .getByRole("button", { name: /^Checkout Flow/ })
    .first()
    .click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/Element node/)).toHaveCount(3);

  // Advisory validation: End is disconnected in the seed.
  await expect(page.getByLabel("Diagram warnings")).toContainText("not connected", {
    timeout: 10_000,
  });

  // Add a node from the structured toolbar.
  await page.getByRole("button", { name: "Add node" }).click();
  await expect(page.getByLabel(/Element node/)).toHaveCount(4);

  // Port-to-port connect (click-click): Review.out → End.in.
  await page.locator('[data-port-id="out"]').nth(1).click();
  await page.locator('[data-port-id="in"]').nth(2).click();
  await expect(page.getByLabel(/Connection/)).toHaveCount(2, { timeout: 10_000 });

  // Edge label inline edit (double-click the seeded edge's hit path).
  await page.locator("[data-connection-id]").first().dblclick();
  const labelInput = page.getByLabel("Edge label");
  await expect(labelInput).toBeVisible({ timeout: 10_000 });
  await labelInput.fill("proceeds");
  await labelInput.press("Enter");
  await expect(page.getByText("proceeds")).toBeVisible();

  // Explicit layered layout moves the Review node.
  const reviewNode = page.getByLabel(/Element node/).nth(1);
  const before = await reviewNode.boundingBox();
  await page.getByRole("button", { name: "Apply layered layout" }).click();
  await expect
    .poll(async () => {
      const box = await reviewNode.boundingBox();
      return box && before ? Math.abs(box.x - before.x) + Math.abs(box.y - before.y) : 0;
    })
    .toBeGreaterThan(50);

  // Autosave converges.
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /Saved revision/ })
      .first(),
  ).toBeVisible({ timeout: 20_000 });

  // Reload: structured view restores with nodes, label, and connections.
  await page.reload();
  const diagram = page.getByLabel("Structured diagram");
  if (!(await diagram.isVisible().catch(() => false))) {
    await page
      .getByRole("button", { name: /^Checkout Flow/ })
      .first()
      .click();
  }
  await expect(diagram).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/Element node/)).toHaveCount(4);
  await expect(page.getByText("proceeds")).toBeVisible();
  await expect(page.getByLabel(/Connection/)).toHaveCount(2);
});

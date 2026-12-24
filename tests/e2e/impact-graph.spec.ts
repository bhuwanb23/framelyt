import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.12.4: Impact Graph Explorer journey.
 * Sign up -> workspace/project -> IDE, seed a 4-entity Product Brain
 * fixture via the same-origin API, open the Graph tab, verify the
 * projection renders (nodes/edges), the inspector responds to node
 * selection, and Trace/Analyze mode stubs are reachable.
 */

async function openIde(page: Page, stamp: number): Promise<void> {
  const email = `graph-${stamp}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Graph User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await page.getByLabel(/new workspace name/i).fill(`Graph Workspace ${stamp}`);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(`graph workspace ${stamp}`, "i") }).click();
  await page.getByLabel(/new project name/i).fill("Graph Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
}

interface Seeded {
  requirementId: string;
  decisionId: string;
}

/** Seed entities + relationships through the browser session (same-origin fetch). */
async function seedBrain(page: Page, stamp: number): Promise<Seeded> {
  return page.evaluate(async (wsName) => {
    const headers = { "Content-Type": "application/json" };
    const unwrap = (j: unknown): Array<Record<string, unknown>> => {
      if (Array.isArray(j)) return j as Array<Record<string, unknown>>;
      const obj = j as Record<string, unknown>;
      const list = obj.workspaces ?? obj.projects ?? obj.items ?? obj.data;
      return Array.isArray(list) ? (list as Array<Record<string, unknown>>) : [];
    };
    const wsRes = await fetch("http://localhost:4000/api/v1/workspaces", {
      credentials: "include",
    });
    const workspaces = unwrap(await wsRes.json());
    const ws = workspaces.find((w) => String(w.name).includes(wsName));
    if (!ws) throw new Error(`workspace not found: ${wsName}`);
    const wsId = String(ws.id);

    const projRes = await fetch(`http://localhost:4000/api/v1/workspaces/${wsId}/projects`, {
      credentials: "include",
    });
    const projects = unwrap(await projRes.json());
    const project = projects.find((p) => String(p.name).includes("Graph Project"));
    if (!project) throw new Error("project not found");
    const projectId = String(project.id);

    async function createEntity(type: string, title: string, payload: Record<string, unknown>) {
      const res = await fetch(`http://localhost:4000/api/v1/projects/${projectId}/entities`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ type, title, status: "ACTIVE", payload }),
      });
      if (!res.ok) throw new Error(`createEntity ${type} -> ${res.status}`);
      return (await res.json()) as { id: string };
    }
    async function link(sourceId: string, targetId: string, type: string) {
      const res = await fetch(`http://localhost:4000/api/v1/entities/${sourceId}/relationships`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ targetId, type }),
      });
      if (!res.ok) throw new Error(`link ${type} -> ${res.status}`);
    }

    const requirement = await createEntity("REQUIREMENT", "WhatsApp integration", {
      statement: "Users can chat over WhatsApp from the CRM",
    });
    const decision = await createEntity("DECISION", "Use WhatsApp API", {
      question: "How to integrate WhatsApp?",
      choice: "Official WhatsApp Business API",
      rationale: "Compliance and reliability",
    });
    const goal = await createEntity("GOAL", "Activation lift", {
      outcome: "Activation rate rises after WhatsApp launch",
    });
    const insight = await createEntity("INSIGHT", "Users ask for WhatsApp", {
      evidenceSummary: "Support tickets repeatedly request WhatsApp messaging",
    });
    await link(requirement.id, decision.id, "SUPPORTED_BY");
    await link(decision.id, goal.id, "DERIVED_FROM");
    await link(insight.id, requirement.id, "REFERENCES");
    return { requirementId: requirement.id, decisionId: decision.id };
  }, `Graph Workspace ${stamp}`);
}

test("impact graph: fixture renders in Graph tab, inspector opens, mode stubs reachable", async ({
  page,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  await openIde(page, stamp);
  const seeded = await seedBrain(page, stamp);

  await page.getByRole("button", { name: /^graph$/i }).click();
  await expect(page.getByTestId("graph-explorer")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });
  await expect(page.getByTestId("graph-edge")).toHaveCount(3, { timeout: 20_000 });
  await expect(page.getByTestId("graph-counts")).toContainText("4 nodes", { timeout: 10_000 });

  // Inspector: select the requirement node.
  await page.locator(`[data-testid="graph-node"][data-node-id="${seeded.requirementId}"]`).click();
  await expect(page.getByTestId("graph-inspector-title")).toContainText("WhatsApp integration", {
    timeout: 10_000,
  });
  await expect(page.getByTestId("graph-inspector-outgoing").first()).toBeVisible({
    timeout: 10_000,
  });

  // Stage 3.12.8: Trace mode finds the recorded path, highlights its edge,
  // and flags hops without evidence (the seeded fixture attaches none).
  await page.getByTestId("graph-mode-trace").click();
  await expect(page.getByTestId("graph-trace-panel")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-trace-from").selectOption(seeded.requirementId);
  await page.getByTestId("graph-trace-to").selectOption(seeded.decisionId);
  await page.getByTestId("graph-trace-run").click();
  await expect(page.getByTestId("graph-trace-hop")).toHaveCount(2, { timeout: 15_000 });
  await expect(page.locator(".graph-edge-trace")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByTestId("graph-trace-missing").first()).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-mode-analyze").click();
  // Stage 3.12.9: Analyze lists coverage gaps for the evidence-less
  // requirement + decision; node badges propagate; click focuses a node.
  await expect(page.getByTestId("graph-analyze-panel")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("graph-analyze-finding")).toHaveCount(2, { timeout: 15_000 });
  await expect(page.getByTestId("graph-node-finding-badge")).toHaveCount(2, { timeout: 15_000 });
  await page
    .locator('[data-testid="graph-analyze-finding"][data-finding-kind="COVERAGE_GAP"]')
    .first()
    .click();
  await expect(page.getByTestId("graph-inspector-title")).toContainText(
    /WhatsApp integration|Use messaging API/,
    { timeout: 10_000 },
  );
  await page.getByTestId("graph-mode-explore").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });

  // Stage 3.12.5: React Flow canvas renders product-aware nodes + styled edges.
  await expect(page.locator(".react-flow__node")).toHaveCount(4, { timeout: 20_000 });
  await expect(page.locator('[data-testid="graph-node"][data-kind="REQUIREMENT"]')).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.locator(".graph-edge-confirmed")).toHaveCount(3, { timeout: 20_000 });

  // Stage 3.12.6: controls/minimap present; keyboard selection + Enter-to-focus;
  // breadcrumb back to whole project; inspector expand action.
  await expect(page.locator(".react-flow__controls")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".react-flow__minimap")).toBeVisible({ timeout: 10_000 });
  await page.locator(`[data-testid="graph-node"][data-node-id="${seeded.requirementId}"]`).click();
  const beforeTitle = (await page.getByTestId("graph-inspector-title").textContent()) ?? "";
  await page.getByTestId("graph-canvas-placeholder").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("graph-inspector-title")).not.toHaveText(beforeTitle, {
    timeout: 10_000,
  });
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("graph-breadcrumb")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("graph-counts")).toContainText("centered view", {
    timeout: 15_000,
  });
  await page.getByTestId("graph-breadcrumb-chip").first().click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });
  await page.locator(`[data-testid="graph-node"][data-node-id="${seeded.decisionId}"]`).click();
  await page.getByTestId("graph-inspector-expand").click();
  await expect(page.getByTestId("graph-counts")).toContainText("centered view", {
    timeout: 15_000,
  });
  await page.getByTestId("graph-reset-view").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });

  // Stage 3.12.7: search narrows to the matching node; stale-only empties the
  // seeded fixture (no STALE edges); focused subgraph centers on selection.
  await page.getByTestId("graph-filter-search").fill("integration");
  await expect(page.getByTestId("graph-node")).toHaveCount(1, { timeout: 15_000 });
  await page.getByTestId("graph-filter-clear").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });
  await page.getByTestId("graph-filter-stale").check();
  await expect(page.getByTestId("graph-empty")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("graph-filter-clear").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });
  await page.locator(`[data-testid="graph-node"][data-node-id="${seeded.decisionId}"]`).click();
  await page.getByTestId("graph-filter-focused").check();
  await expect(page.getByTestId("graph-counts")).toContainText("centered view", {
    timeout: 15_000,
  });
  await page.getByTestId("graph-filter-focused").uncheck();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });

  // Stage 3.12.10: simulate REMOVE on the requirement — overlay only,
  // affected nodes listed, Clear restores the untouched project graph.
  await page.locator(`[data-testid="graph-node"][data-node-id="${seeded.requirementId}"]`).click();
  await page.getByTestId("graph-inspector-simulate-run").click();
  await expect(page.getByTestId("graph-impact-panel")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("graph-impact-node")).toHaveCount(3, { timeout: 15_000 });
  await page.getByTestId("graph-impact-clear").click();
  await expect(page.getByTestId("graph-impact-panel")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 15_000 });

  // Stage 3.12.11: assistant starter question answers with citations;
  // clicking a citation focuses that node in the inspector.
  await page.getByTestId("graph-assistant-toggle").click();
  await expect(page.getByTestId("graph-assistant-panel")).toBeVisible({ timeout: 10_000 });
  const titleBeforeAsk = (await page.getByTestId("graph-inspector-title").textContent()) ?? "";
  await page.getByTestId("graph-assistant-starter-why").click();
  await expect(page.getByTestId("graph-assistant-answer")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("graph-assistant-citation")).toHaveCount(3, { timeout: 15_000 });
  await page
    .locator(`[data-testid="graph-assistant-citation"][data-node-id="${seeded.decisionId}"]`)
    .click();
  await expect(page.getByTestId("graph-inspector-title")).not.toHaveText(titleBeforeAsk, {
    timeout: 10_000,
  });

  // Stage 3.12.12: suggestions list the evidence gap; accepting writes the
  // link through the relationships API and the canvas gains the new edge.
  await page.getByTestId("graph-mode-analyze").click();
  await expect(page.getByTestId("graph-suggestion")).toHaveCount(1, { timeout: 20_000 });
  await page.getByTestId("graph-suggestion-accept").first().click();
  await expect(page.getByTestId("graph-suggestion")).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId("graph-edge")).toHaveCount(4, { timeout: 20_000 });

  // Stage 3.12.13: scenario simulation applies a hypothetical removal to a
  // cloned graph (canvas loses the node), discarding restores canonical state.
  await page.locator(`[data-testid="graph-node"][data-node-id="${seeded.requirementId}"]`).click();
  await page.getByTestId("graph-mode-scenario").click();
  await expect(page.getByTestId("graph-scenario-panel")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-scenario-add-op").click();
  await expect(page.getByTestId("graph-scenario-op")).toHaveCount(1, { timeout: 10_000 });
  await page.getByTestId("graph-scenario-run").click();
  await expect(page.getByTestId("graph-scenario-result")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("graph-scenario-applied")).toHaveCount(1, { timeout: 10_000 });
  await expect(page.getByTestId("graph-node")).toHaveCount(3, { timeout: 20_000 });
  await page.getByTestId("graph-scenario-discard").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });
});

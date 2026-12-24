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
  // Hydration race guard: a fill that lands before React attaches handlers is
  // silently dropped by the controlled input, so retry fill+click until the
  // seeded project (and its Open IDE link) actually appears.
  const openIdeLink = page.getByRole("link", { name: /open ide/i });
  for (let attempt = 0; attempt < 12; attempt++) {
    if ((await openIdeLink.count()) > 0) break;
    await page.getByLabel(/new project name/i).fill("Graph Project");
    await page.getByRole("button", { name: /create project/i }).click();
    await page.waitForTimeout(1500);
  }
  await expect(openIdeLink).toBeVisible({ timeout: 30_000 });
  await openIdeLink.click();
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
    return { requirementId: requirement.id, decisionId: decision.id, projectId };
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

  // Stage 3.12.14: compare current vs scenario diffs the hypothetical removal.
  await page.locator(`[data-testid="graph-node"][data-node-id="${seeded.requirementId}"]`).click();
  await page.getByTestId("graph-mode-scenario").click();
  await page.getByTestId("graph-scenario-add-op").click();
  await expect(page.getByTestId("graph-scenario-op")).toHaveCount(1, { timeout: 10_000 });
  await page.getByTestId("graph-mode-compare").click();
  await expect(page.getByTestId("graph-compare-panel")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-compare-run").click();
  await expect(page.getByTestId("graph-compare-summary")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("graph-compare-removed-node")).toHaveCount(1, { timeout: 10_000 });
  await page.getByTestId("graph-mode-scenario").click();
  await page.getByTestId("graph-scenario-run").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(3, { timeout: 20_000 });
  await page.getByTestId("graph-scenario-discard").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });

  // Stage 3.12.15: prepare a change proposal from the inspector; canonical untouched.
  await page.locator(`[data-testid="graph-node"][data-node-id="${seeded.requirementId}"]`).click();
  await expect(page.getByTestId("graph-prepare-panel")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-prepare-title").fill("WhatsApp integration v2");
  await page.getByTestId("graph-prepare-run").click();
  await expect(page.getByTestId("graph-proposal-card")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("graph-proposal-card")).toContainText("DRAFT");
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });

  // Stage 3.12.16: proposals panel — preview the diff, submit, self-approval is blocked.
  await page.getByTestId("graph-mode-proposals").click();
  await expect(page.getByTestId("graph-proposals-panel")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-proposal-item-0").click();
  await expect(page.getByTestId("graph-proposal-detail")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-proposal-preview").click();
  await expect(page.getByTestId("graph-proposal-preview-summary")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("graph-proposal-submit").click();
  await expect(page.getByTestId("graph-proposal-detail")).toContainText("PENDING", {
    timeout: 15_000,
  });
  await page.getByTestId("graph-proposal-approve").click();
  await expect(page.getByTestId("graph-proposals-error")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("graph-mode-explore").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });

  // Stage 3.12.17: time travel — load an as-of graph, inspect badges + node timeline, exit.
  await page.getByTestId("graph-mode-history").click();
  await expect(page.getByTestId("graph-history-panel")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-history-at").fill("2027-06-01T12:00");
  await page.getByTestId("graph-history-load").click();
  await expect(page.getByTestId("graph-history-summary")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("graph-history-completeness")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });
  await page.locator(`[data-testid="graph-node"][data-node-id="${seeded.requirementId}"]`).click();
  await expect(page.getByTestId("graph-timeline-panel")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("graph-timeline-entry").first()).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-history-exit").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });

  // Stage 3.12.18: freshness diagnostics visible; external mutation raises the stale banner.
  await page.getByTestId("graph-mode-explore").click();
  await expect(page.getByTestId("graph-freshness-info")).toBeVisible({ timeout: 15_000 });
  const mutated = await page.evaluate(async (entityId) => {
    const ent = await (
      await fetch(`http://localhost:4000/api/v1/entities/${entityId}`, { credentials: "include" })
    ).json();
    const res = await fetch(`http://localhost:4000/api/v1/entities/${entityId}`, {
      credentials: "include",
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "WhatsApp integration (freshness probe)",
        expectedVersion: ent.version,
      }),
    });
    if (!res.ok) return false;
    window.dispatchEvent(new Event("focus"));
    return true;
  }, seeded.requirementId);
  expect(mutated).toBe(true);
  await expect(page.getByTestId("graph-stale-banner")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("graph-stale-refresh").click();
  await expect(page.getByTestId("graph-stale-banner")).toHaveCount(0, { timeout: 15_000 });
  await expect(
    page.locator(`[data-testid="graph-node"][data-node-id="${seeded.requirementId}"]`),
  ).toContainText("freshness probe", { timeout: 15_000 });

  // Stage 3.12.19: health dashboard in Analyze — coverage indicators + quality note.
  await page.getByTestId("graph-mode-analyze").click();
  await expect(page.getByTestId("graph-health-dashboard")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("graph-health-coverage")).toContainText("Evidence coverage", {
    timeout: 10_000,
  });
  await expect(page.getByTestId("graph-health-statistics")).toContainText("broken reference", {
    timeout: 10_000,
  });
  await page.getByTestId("graph-health-suggestions-link").click();
  await expect(page.getByTestId("graph-suggestions")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-mode-explore").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });

  // Stage 3.12.20: Requirements workspace deep-link — open the seeded
  // requirement (title carries the 3.12.18 freshness-probe rename), use its
  // editor's graph entry point, and verify the origin chip + return path.
  await page.getByRole("button", { name: /^requirements$/i }).click();
  await page.locator('[aria-label="Requirement list"] button:has-text("freshness probe")').click();
  await page.getByTestId("requirement-open-in-graph").click();
  await expect(page.getByTestId("graph-focus-from")).toContainText("From Requirements", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("graph-breadcrumb-chip").first()).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("graph-reset-view").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });
  await expect(page.getByTestId("graph-focus-from")).toHaveCount(0, { timeout: 10_000 });

  // Stage 3.12.21: client-side exports of the visible (authorized) graph.
  const readDownload = async (trigger: () => Promise<void>) => {
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 20_000 }),
      trigger(),
    ]);
    const path = await download.path();
    expect(path).toBeTruthy();
    const fs = await import("node:fs");
    return fs.readFileSync(path!, "utf8");
  };
  const jsonText = await readDownload(() => page.getByTestId("graph-export-json").click());
  const json = JSON.parse(jsonText) as {
    nodes: Array<{ id: string }>;
    edges: Array<{ id: string }>;
    legend: Array<{ kind: string }>;
    graphVersion: number | null;
  };
  expect(json.nodes.map((n) => n.id).sort()).toEqual(
    expect.arrayContaining([seeded.requirementId, seeded.decisionId]),
  );
  expect(json.nodes).toHaveLength(4);
  // 3 seeded edges + 1 applied by the 3.12.16 proposals tail.
  expect(json.edges).toHaveLength(4);
  expect(json.legend.map((l) => l.kind)).toContain("REQUIREMENT");
  const csvText = await readDownload(() => page.getByTestId("graph-export-csv").click());
  expect(csvText).toContain("SUPPORTED_BY");
  expect(csvText).toContain(seeded.requirementId);
  expect(csvText.trimEnd().split("\n")).toHaveLength(5);
  const svgText = await readDownload(() => page.getByTestId("graph-export-svg").click());
  expect(svgText).toContain("Use WhatsApp API");
  expect(svgText).toContain("Legend");
  expect(svgText).toContain("framelyt-impact-graph");
  const pngText = await readDownload(() => page.getByTestId("graph-export-png").click());
  expect(pngText.length).toBeGreaterThan(0);

  // Stage 3.12.22: Impact Lens + legend collapse + saved view + context menu.
  await page.getByTestId("graph-lens-engineering").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(1, { timeout: 10_000 });
  await page.getByTestId("graph-view-name").fill("Engineering only");
  await page.getByTestId("graph-view-save").click();
  await expect(page.getByTestId("graph-view-apply")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-lens-all").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 10_000 });
  await page.getByTestId("graph-view-apply").first().click();
  await expect(page.getByTestId("graph-node")).toHaveCount(1, { timeout: 10_000 });
  await page.getByTestId("graph-lens-all").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 10_000 });
  // Legend cluster collapse hides the decision node; expanding restores it.
  await page.getByTestId("graph-legend-kind-DECISION").click();
  await expect(
    page.locator(`[data-testid="graph-node"][data-node-id="${seeded.decisionId}"]`),
  ).toHaveCount(0, { timeout: 10_000 });
  await page.getByTestId("graph-legend-kind-DECISION").click();
  await expect(
    page.locator(`[data-testid="graph-node"][data-node-id="${seeded.decisionId}"]`),
  ).toBeVisible({ timeout: 10_000 });
  // Node context menu: right-click the decision, focus it from the menu.
  await page
    .locator(`[data-testid="graph-node"][data-node-id="${seeded.decisionId}"]`)
    .click({ button: "right" });
  await expect(page.getByTestId("graph-node-context-menu")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("graph-context-focus").click();
  await expect(page.getByTestId("graph-reset-view")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("graph-reset-view").click();
  await expect(page.getByTestId("graph-node")).toHaveCount(4, { timeout: 20_000 });

  // Stage 3.12.24 Step 13 (security): an unauthorized second account gets no
  // graph data — restricted entities and hidden relationships stay excluded.
  // Runs last because the sign-up replaces this browser context's session.
  const outsider = await page.evaluate(async (projectId) => {
    const apiBase = "http://localhost:4000/api/v1";
    const signup = await fetch(`${apiBase}/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:4000" },
      credentials: "include",
      body: JSON.stringify({
        name: "Graph Outsider",
        email: `e2e-outsider-${Date.now()}@example.com`,
        password: "TestPass123!",
      }),
    });
    if (!signup.ok) return { graphStatus: -1, body: `signup:${signup.status}` };
    const res = await fetch(`${apiBase}/projects/${projectId}/graph`, {
      credentials: "include",
    });
    return { graphStatus: res.status, body: await res.text() };
  }, seeded.projectId);
  expect([401, 403, 404]).toContain(outsider.graphStatus);
  expect(outsider.body).not.toContain("WhatsApp integration");
  expect(outsider.body).not.toContain("Use WhatsApp API");
});

import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.11: live visual bindings — CHART/TABLE/DIAGRAM render
 * inline payloads; ROADMAP/METRIC/PRODUCT_REFERENCE resolve through
 * the visuals read-model; broken bindings show placeholders, never
 * a crash.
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

const API = "http://localhost:4000/api/v1";

type Json = Record<string, unknown>;

async function readJson(res: {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
}): Promise<Json> {
  const body = (await res.json()) as Json;
  expect(res.ok(), JSON.stringify(body)).toBeTruthy();
  return body;
}

interface VisualEntry {
  elementId: string;
  kind: string;
  status: string;
  title?: string;
  value?: string;
  items?: Array<{ label: string; status?: string }>;
}

test("visuals: bound kinds resolve live, broken refs placeholder", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-visuals-${stamp}@example.com`;
  const wsName = `PresVisuals WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Visuals User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Visuals Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Visuals Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const requirement = await readJson(
    await request.post(`${API}/projects/${projectId}/requirements`, {
      headers,
      data: {
        title: "Patient can book appointments",
        description: "Patients book an available slot and see a confirmation.",
      },
    }),
  );
  const roadmap = await readJson(
    await request.post(`${API}/projects/${projectId}/roadmaps`, {
      headers,
      data: { title: "2026 Launch Plan" },
    }),
  );
  const roadmapId = roadmap.id as string;
  await readJson(
    await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers,
      data: { roadmapId, title: "Ship beta", itemType: "MILESTONE" },
    }),
  );
  await readJson(
    await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers,
      data: { roadmapId, title: "General availability", itemType: "RELEASE" },
    }),
  );

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Visuals deck" },
    }),
  );
  const deckId = deck.id as string;
  const slide = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: {
        expectedVersion: deck.version,
        elements: [
          {
            id: "chart-1",
            kind: "CHART",
            chartType: "BAR",
            title: "Growth",
            data: { labels: ["Q1", "Q2"], values: [3, 7] },
            x: 20,
            y: 20,
            width: 400,
            height: 220,
          },
          {
            id: "diag-1",
            kind: "DIAGRAM",
            title: "Flow",
            nodes: [
              { id: "a", label: "Start" },
              { id: "b", label: "Ship" },
            ],
            edges: [{ from: "a", to: "b" }],
            x: 440,
            y: 20,
            width: 400,
            height: 220,
          },
          {
            id: "table-1",
            kind: "TABLE",
            headers: ["Metric", "Value"],
            rows: [["Signups", "42"]],
            x: 860,
            y: 20,
            width: 400,
            height: 220,
          },
          {
            id: "rm-1",
            kind: "ROADMAP",
            roadmapId,
            title: "Plan",
            x: 20,
            y: 260,
            width: 600,
            height: 200,
          },
          {
            id: "met-1",
            kind: "METRIC",
            entityId: requirement.id,
            metricKey: "version",
            label: "Requirement version",
            x: 640,
            y: 260,
            width: 300,
            height: 200,
          },
          {
            id: "ref-1",
            kind: "PRODUCT_REFERENCE",
            entityId: requirement.id,
            entityType: "REQUIREMENT",
            label: "Booking requirement",
            x: 960,
            y: 260,
            width: 300,
            height: 200,
          },
          {
            id: "rm-bad",
            kind: "ROADMAP",
            roadmapId: "no-such-roadmap",
            x: 20,
            y: 480,
            width: 400,
            height: 220,
          },
          {
            id: "met-bad",
            kind: "METRIC",
            entityId: "no-such-entity",
            metricKey: "version",
            x: 440,
            y: 480,
            width: 400,
            height: 220,
          },
        ],
      },
    }),
  );
  const slideId = slide.id as string;

  // Read-model resolves bindings and flags broken ones.
  const visualsRes = await readJson(
    await request.get(`${API}/presentations/${deckId}/slides/${slideId}/visuals`, { headers }),
  );
  const visuals = visualsRes.visuals as VisualEntry[];
  const byId = new Map(visuals.map((v) => [v.elementId, v]));
  expect(byId.get("rm-1")?.status).toBe("ok");
  expect(byId.get("rm-1")?.items?.map((i) => i.label)).toContain("Ship beta");
  expect(byId.get("met-1")?.status).toBe("ok");
  expect(byId.get("met-1")?.value).toBe(String(requirement.version));
  expect(byId.get("ref-1")?.status).toBe("ok");
  expect(byId.get("ref-1")?.title).toBe("Booking requirement");
  expect(byId.get("rm-bad")?.status).toBe("missing");
  expect(byId.get("met-bad")?.status).toBe("missing");

  // Studio renders every visual kind on the stage.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const stage = page.getByLabel("Slide editor");
  const chart = stage.getByTestId("visual-chart");
  await expect(chart).toBeVisible({ timeout: 20_000 });
  await expect(chart).toContainText("Growth");
  await expect(chart.locator("svg rect")).toHaveCount(2);

  const diagram = stage.getByTestId("visual-diagram");
  await expect(diagram).toContainText("Start");
  await expect(diagram).toContainText("Ship");

  await expect(stage.getByTestId("visual-table")).toContainText("Signups");

  const roadmapVisual = stage.getByTestId("visual-roadmap");
  await expect(roadmapVisual).toBeVisible({ timeout: 20_000 });
  await expect(roadmapVisual).toContainText("Ship beta");
  await expect(roadmapVisual).toContainText("General availability");

  const metric = stage.getByTestId("visual-metric");
  await expect(metric).toContainText("Requirement version");

  await expect(stage.getByTestId("visual-product-reference")).toContainText("Booking requirement");

  // Broken bindings placeholder instead of crashing the stage.
  const missing = stage.getByTestId("visual-missing");
  await expect(missing).toHaveCount(2);
  await expect(missing.first()).toContainText("Missing roadmap");
  await expect(page.getByLabel("Presentation studio")).toBeVisible();
});

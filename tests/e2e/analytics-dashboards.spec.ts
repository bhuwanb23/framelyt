import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.10: dashboards — saved widget collections persist
 * with version-checked updates (409 on stale version), unknown
 * widget metrics are rejected, and the studio renders KPI cards
 * plus Recharts line/bar surfaces with period + definition
 * context. The builder creates a dashboard from the UI.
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
type Hdrs = { Cookie: string };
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

test("dashboards: CRUD + version check, unknown metric rejected, charts render, builder saves", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-dash-${stamp}@example.com`;
  const wsName = `Analytics Dash WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Dashboard User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Dashboard Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Dashboard Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const metric = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics`, {
      headers: owner,
      data: {
        key: "signups",
        name: "Signups",
        definition: "New workspace signups per day.",
        aggregation: "SUM",
        timeGrain: "DAY",
      },
    }),
  );
  const metricId = metric.id as string;
  for (const [periodStart, value] of [
    ["2026-01-01T00:00:00.000Z", 10],
    ["2026-01-02T00:00:00.000Z", 20],
    ["2026-01-03T00:00:00.000Z", 30],
  ] as const) {
    await readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
        headers: owner,
        data: { periodStart, value, dimensions: {} },
      }),
    );
  }

  const widgets = [
    { id: "kpi", kind: "KPI_CARD", metricId, title: "Signups latest" },
    { id: "line", kind: "LINE_CHART", metricId, title: "Signups trend" },
    { id: "bar", kind: "BAR_CHART", metricId, title: "Signups by day" },
    { id: "table", kind: "TABLE", metricId, title: "Signups table" },
  ];
  const dashboard = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/dashboards`, {
      headers: owner,
      data: { title: "Overview", widgets },
    }),
  );
  const dashboardId = dashboard.id as string;
  expect(dashboard.version).toBe(1);

  // Unknown widget metric rejected.
  const bad = await request.post(`${API}/projects/${projectId}/analytics/dashboards`, {
    headers: owner,
    data: {
      title: "Bad",
      widgets: [{ id: "x", kind: "KPI_CARD", metricId: "no-such-metric" }],
    },
  });
  expect(bad.status(), "unknown widget metric rejected").toBe(400);

  // Version-checked update + stale version conflict.
  const updated = await readJson(
    await request.patch(`${API}/projects/${projectId}/analytics/dashboards/${dashboardId}`, {
      headers: owner,
      data: { expectedVersion: 1, title: "Overview v2" },
    }),
  );
  expect(updated.version).toBe(2);
  expect(updated.title).toBe("Overview v2");
  const stale = await request.patch(
    `${API}/projects/${projectId}/analytics/dashboards/${dashboardId}`,
    { headers: owner, data: { expectedVersion: 1, title: "Stale write" } },
  );
  expect(stale.status(), "stale dashboard version conflicts").toBe(409);

  // UI: dashboard renders KPI + chart surfaces with definition context.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  const dashboardsRegion = page.getByLabel("Dashboards");
  await expect(dashboardsRegion).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Widget Signups latest")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Widget Signups latest")).toContainText("30");
  await expect(page.getByLabel("Widget Signups latest")).toContainText("Latest period 2026-01-03");
  await expect(page.getByLabel("Widget Signups trend").getByRole("application")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByLabel("Widget Signups by day").getByRole("application")).toBeVisible();
  await expect(page.getByLabel("Widget Signups table")).toContainText("2026-01-02");

  // Builder: create a second dashboard from the UI.
  await fillSettled(page.getByLabel("Dashboard title"), "UI built");
  await expect
    .poll(async () => page.getByLabel("Widget metric").locator("option").count(), {
      timeout: 20_000,
    })
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Add widget", exact: true }).click({ timeout: 20_000 });
  await page.getByRole("button", { name: "Save dashboard", exact: true }).click({
    timeout: 20_000,
  });
  const select = page.getByLabel("Dashboard");
  await expect
    .poll(async () => select.locator("option", { hasText: "UI built" }).count(), {
      timeout: 20_000,
    })
    .toBeGreaterThan(0);
});

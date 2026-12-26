import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.8: calculation engine — deterministic SUM over a
 * seeded fixture (repeated calls identical), series points in
 * order, empty-set policy (AVERAGE ⇒ null), and the results
 * panel rendering the calculated series.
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

test("calculation: deterministic SUM, series order, empty policy, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-calc-${stamp}@example.com`;
  const wsName = `Analytics Calc WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Calc User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Calc Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Calc Project").first()).toBeVisible({ timeout: 15_000 });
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
        key: "daily_revenue",
        name: "Daily Revenue",
        definition: "Recognized revenue per day.",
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

  const calc1 = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/calculate`, {
      headers: owner,
      data: {},
    }),
  );
  expect(calc1.value).toBe(60);
  expect(calc1.rowCount).toBe(3);
  expect(calc1.aggregation).toBe("SUM");
  expect(calc1.calculationVersion).toBe(1);

  // Determinism: a second identical call returns the identical result.
  const calc2 = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/calculate`, {
      headers: owner,
      data: {},
    }),
  );
  expect(calc2).toEqual(calc1);

  const series = await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${metricId}/series`, {
      headers: owner,
    }),
  );
  const points = series.points as Array<{ periodStart: string; value: number | null }>;
  expect(points.map((p) => p.value)).toEqual([10, 20, 30]);
  expect(points[0]!.periodStart).toContain("2026-01-01");

  // Empty-set policy: AVERAGE of nothing is null, not 0.
  const emptyMetric = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics`, {
      headers: owner,
      data: {
        key: "avg_score",
        name: "Avg Score",
        definition: "Average satisfaction score.",
        aggregation: "AVERAGE",
      },
    }),
  );
  const emptyCalc = await readJson(
    await request.post(
      `${API}/projects/${projectId}/metrics/${emptyMetric.id as string}/calculate`,
      { headers: owner, data: {} },
    ),
  );
  expect(emptyCalc.value).toBeNull();

  // UI panel renders the series for the SUM metric.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Calculation")).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("button", { name: /Daily Revenue/ })
    .first()
    .click({ timeout: 20_000 });
  await page.getByRole("button", { name: "Calculate metric", exact: true }).click({
    timeout: 20_000,
  });
  await expect(page.getByLabel("Calculation result")).toContainText("Value: 30", {
    timeout: 20_000,
  });
  await expect(page.getByRole("cell", { name: "10" }).first()).toBeVisible();
});

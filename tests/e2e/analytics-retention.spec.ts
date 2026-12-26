import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.12: retention & cohort analysis — classic vs
 * rolling cohorts over activity measurements match
 * independently verified cells on a controlled dataset
 * (Jan cohort u1/u2/u3 with u1 returning after a gap; Feb
 * cohort u4/u5), incomplete trailing periods are flagged,
 * saved RETENTION analyses run, and the panel renders.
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

test("retention: classic/rolling cohorts, incomplete periods, saved run, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-retention-${stamp}@example.com`;
  const wsName = `Analytics Retention WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Retention User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Retention Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Retention Project").first()).toBeVisible({ timeout: 15_000 });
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
        key: "user_activity",
        name: "User Activity",
        definition: "Daily active events by subject.",
        aggregation: "COUNT",
      },
    }),
  );
  const metricId = metric.id as string;

  // u1 Jan/Feb/Apr (returning after gap), u2 Jan/Feb, u3 Jan,
  // u4 Feb/Mar, u5 Feb.
  const activity: Array<[string, string]> = [
    ["u1", "2026-01-15T00:00:00.000Z"],
    ["u1", "2026-02-15T00:00:00.000Z"],
    ["u1", "2026-04-15T00:00:00.000Z"],
    ["u2", "2026-01-15T00:00:00.000Z"],
    ["u2", "2026-02-15T00:00:00.000Z"],
    ["u3", "2026-01-15T00:00:00.000Z"],
    ["u4", "2026-02-15T00:00:00.000Z"],
    ["u4", "2026-03-15T00:00:00.000Z"],
    ["u5", "2026-02-15T00:00:00.000Z"],
  ];
  for (const [subject, periodStart] of activity) {
    await readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
        headers: owner,
        data: { periodStart, value: 1, dimensions: { event: "active", subject } },
      }),
    );
  }

  type Cell = { retained: number; rate: number | null; complete: boolean };
  type Cohort = { cohortStart: string; size: number; cells: Cell[] };

  const classic = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/retention`, {
      headers: owner,
      data: { mode: "CLASSIC", grain: "MONTH" },
    }),
  );
  const classicCohorts = classic.cohorts as Cohort[];
  expect(classic.subjectCount).toBe(5);
  expect(classicCohorts).toHaveLength(2);
  expect(classicCohorts[0]!.cohortStart).toBe("2026-01-01T00:00:00.000Z");
  expect(classicCohorts[0]!.size).toBe(3);
  expect(classicCohorts[0]!.cells.map((c) => c.retained)).toEqual([3, 2, 0, 1]);
  expect(classicCohorts[0]!.cells.map((c) => c.rate)).toEqual([1, 0.6666666667, 0, 0.3333333333]);
  expect(classicCohorts[1]!.cells.map((c) => c.retained)).toEqual([2, 1, 0]);

  // Rolling differs from classic at age >= 2 for the Jan cohort.
  const rolling = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/retention`, {
      headers: owner,
      data: { mode: "ROLLING", grain: "MONTH" },
    }),
  );
  const rollingJan = (rolling.cohorts as Cohort[])[0]!;
  expect(rollingJan.cells.map((c) => c.retained)).toEqual([3, 2, 1, 1]);

  // Window extending past observed data flags incomplete cells.
  const extended = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/retention`, {
      headers: owner,
      data: { mode: "CLASSIC", grain: "MONTH", to: "2026-06-15T00:00:00.000Z" },
    }),
  );
  const extJan = (extended.cohorts as Cohort[])[0]!;
  const last = extJan.cells[extJan.cells.length - 1]!;
  expect(last.complete).toBe(false);
  expect(last.rate).toBeNull();

  // Invalid mode rejected.
  const bad = await request.post(`${API}/projects/${projectId}/metrics/${metricId}/retention`, {
    headers: owner,
    data: { mode: "WEEKLY" },
  });
  expect(bad.status(), "unknown retention mode rejected").toBe(400);

  // Saved RETENTION analysis runs through the analyses endpoint.
  const saved = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/analyses`, {
      headers: owner,
      data: {
        title: "Monthly classic retention",
        kind: "RETENTION",
        spec: { metricId, mode: "CLASSIC", grain: "MONTH" },
      },
    }),
  );
  const run = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/analyses/${saved.id as string}/run`,
      { headers: owner, data: {} },
    ),
  );
  expect((run.cohorts as Cohort[])[0]!.cells.map((c) => c.retained)).toEqual([3, 2, 0, 1]);

  // UI panel.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Retention analysis")).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Retention grain").selectOption("MONTH");
  await page.getByRole("button", { name: "Run retention", exact: true }).click({ timeout: 20_000 });
  const retentionResult = page.getByLabel("Retention result");
  await expect(retentionResult).toContainText("2026-01-01", { timeout: 20_000 });
  await expect(retentionResult).toContainText("66.7%");
});

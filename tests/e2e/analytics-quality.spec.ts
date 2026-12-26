import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.7: data quality — a metric with a missing day and a
 * duplicate period reports WARNINGS with the defect named, via
 * both the API and the studio quality panel.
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

test("quality: gap + duplicate detected by API and panel", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-quality-${stamp}@example.com`;
  const wsName = `Analytics Quality WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Quality User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Quality Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Quality Project").first()).toBeVisible({ timeout: 15_000 });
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
        key: "daily_signups",
        name: "Daily Signups",
        definition: "New signups per day.",
        aggregation: "COUNT",
        timeGrain: "DAY",
      },
    }),
  );
  const metricId = metric.id as string;

  const record = async (periodStart: string, value: number) =>
    readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
        headers: owner,
        data: { periodStart, value, dimensions: {} },
      }),
    );
  await record("2026-01-01T00:00:00.000Z", 10);
  await record("2026-01-01T00:00:00.000Z", 10); // duplicate period
  await record("2026-01-03T00:00:00.000Z", 30); // 2026-01-02 missing

  const report = await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${metricId}/quality`, {
      headers: owner,
    }),
  );
  expect(report.status).toBe("WARNINGS");
  expect(report.expectedPeriods).toBe(3);
  expect(report.presentPeriods).toBe(2);
  expect(report.duplicateRows).toBe(1);
  expect(report.missingPeriodStarts).toEqual(["2026-01-02T00:00:00.000Z"]);
  expect(typeof report.score).toBe("number");
  expect(report.score as number).toBeLessThan(100);

  // UI panel surfaces the same verdict.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Data quality")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Load data quality", exact: true }).click({
    timeout: 20_000,
  });
  await expect(page.getByLabel("Data quality report")).toContainText("WARNINGS", {
    timeout: 20_000,
  });
  await expect(page.getByLabel("Data quality report")).toContainText("Missing periods: 1");
});

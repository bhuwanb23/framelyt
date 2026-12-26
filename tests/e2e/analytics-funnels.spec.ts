import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.11: funnel analysis — ordered unique-subject
 * conversion over event measurements matches independently
 * verified counts on a controlled dataset (u1 completes, u2
 * stops at step 2, u3 at step 1, u4 violates order), saved
 * FUNNEL analyses run through the analyses endpoint, invalid
 * specs are rejected, and the funnel panel renders results.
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

test("funnel: verified counts, saved analysis run, spec rejection, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-funnel-${stamp}@example.com`;
  const wsName = `Analytics Funnel WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Funnel User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Funnel Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Funnel Project").first()).toBeVisible({ timeout: 15_000 });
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
        key: "onboarding_events",
        name: "Onboarding Events",
        definition: "Onboarding funnel events by subject.",
        aggregation: "COUNT",
      },
    }),
  );
  const metricId = metric.id as string;

  const events: Array<[string, string, string]> = [
    ["u1", "account_created", "2026-01-01T00:00:00.000Z"],
    ["u1", "workspace_configured", "2026-01-02T00:00:00.000Z"],
    ["u1", "first_customer", "2026-01-03T00:00:00.000Z"],
    ["u2", "account_created", "2026-01-01T00:00:00.000Z"],
    ["u2", "workspace_configured", "2026-01-02T00:00:00.000Z"],
    ["u3", "account_created", "2026-01-01T00:00:00.000Z"],
    ["u4", "workspace_configured", "2026-01-01T00:00:00.000Z"],
    ["u4", "account_created", "2026-01-02T00:00:00.000Z"],
    ["u4", "first_customer", "2026-01-03T00:00:00.000Z"],
  ];
  for (const [subject, event, periodStart] of events) {
    await readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
        headers: owner,
        data: { periodStart, value: 1, dimensions: { event, subject } },
      }),
    );
  }

  const steps = [
    { key: "created", event: "account_created" },
    { key: "configured", event: "workspace_configured" },
    { key: "customer", event: "first_customer" },
  ];
  const result = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/funnel`, {
      headers: owner,
      data: { steps },
    }),
  );
  const stepRows = result.steps as Array<{ count: number; conversionFromPrevious: number | null }>;
  expect(stepRows.map((s) => s.count)).toEqual([4, 2, 1]);
  expect(stepRows[1]!.conversionFromPrevious).toBe(0.5);
  expect(stepRows[2]!.conversionFromPrevious).toBe(0.5);
  expect(result.overallConversion).toBe(0.25);
  expect(result.enteredCount).toBe(4);
  expect(result.convertedCount).toBe(1);
  expect(result.medianTimeToConvertHours).toBe(48);

  // Invalid spec: duplicate step events rejected.
  const bad = await request.post(`${API}/projects/${projectId}/metrics/${metricId}/funnel`, {
    headers: owner,
    data: {
      steps: [
        { key: "a", event: "account_created" },
        { key: "b", event: "account_created" },
      ],
    },
  });
  expect(bad.status(), "duplicate step events rejected").toBe(400);

  // Saved FUNNEL analysis runs through the analyses endpoint.
  const saved = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/analyses`, {
      headers: owner,
      data: { title: "Onboarding funnel", kind: "FUNNEL", spec: { metricId, steps } },
    }),
  );
  const run = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/analyses/${saved.id as string}/run`,
      {
        headers: owner,
        data: {},
      },
    ),
  );
  expect((run.steps as Array<{ count: number }>).map((s) => s.count)).toEqual([4, 2, 1]);

  // UI panel.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Funnel analysis")).toBeVisible({ timeout: 20_000 });
  await fillSettled(
    page.getByLabel("Funnel steps"),
    "account_created\nworkspace_configured\nfirst_customer",
  );
  await page.getByRole("button", { name: "Run funnel", exact: true }).click({ timeout: 20_000 });
  const funnelResult = page.getByLabel("Funnel result");
  await expect(funnelResult).toContainText("account_created", { timeout: 20_000 });
  await expect(funnelResult).toContainText("Overall conversion: 25%");
  await expect(funnelResult).toContainText("first_customer");
});

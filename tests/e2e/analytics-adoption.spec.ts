import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.13: feature adoption & engagement — adoption
 * rates use the eligible population (signed_up subjects only;
 * ineligible u7 usage excluded), low-adoption flags fire,
 * saved ENGAGEMENT analyses run, and the panel renders.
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

test("adoption: eligible-population rates, low flag, saved ENGAGEMENT run, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-adoption-${stamp}@example.com`;
  const wsName = `Analytics Adoption WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Adoption User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Adoption Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Adoption Project").first()).toBeVisible({ timeout: 15_000 });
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
        key: "feature_events",
        name: "Feature Events",
        definition: "Product feature usage events by subject.",
        aggregation: "COUNT",
      },
    }),
  );
  const metricId = metric.id as string;

  type Row = [string, string, string, string]; // subject, event, feature, periodStart
  const rows: Row[] = [
    ...["u1", "u2", "u3", "u4", "u5", "u6"].map((s): Row => [
      s,
      "signed_up",
      "",
      "2026-01-05T00:00:00.000Z",
    ]),
    ["u1", "used", "search", "2026-01-10T00:00:00.000Z"],
    ["u1", "used", "search", "2026-02-10T00:00:00.000Z"],
    ["u2", "used", "search", "2026-01-12T00:00:00.000Z"],
    ["u3", "used", "search", "2026-02-12T00:00:00.000Z"],
    ["u7", "used", "search", "2026-01-12T00:00:00.000Z"],
    ["u1", "used", "export", "2026-01-20T00:00:00.000Z"],
  ];
  for (const [subject, event, feature, periodStart] of rows) {
    await readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
        headers: owner,
        data: {
          periodStart,
          value: 1,
          dimensions: feature ? { event, subject, feature } : { event, subject },
        },
      }),
    );
  }

  type FeatureRow = {
    feature: string;
    uniqueUsers: number;
    adoptionRate: number | null;
    frequencyPerUser: number | null;
    repeatRate: number | null;
    lowAdoption: boolean;
  };
  const result = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/adoption`, {
      headers: owner,
      data: { eligibleEvent: "signed_up", grain: "MONTH", lowAdoptionThreshold: 0.2 },
    }),
  );
  expect(result.eligibleCount).toBe(6);
  expect(result.subjectCount).toBe(7);
  const features = result.features as FeatureRow[];
  const search = features.find((f) => f.feature === "search")!;
  expect(search.uniqueUsers).toBe(3);
  expect(search.adoptionRate).toBe(0.5);
  expect(search.frequencyPerUser).toBe(1.3333333333);
  expect(search.repeatRate).toBe(0.3333333333);
  expect(search.lowAdoption).toBe(false);
  const exportF = features.find((f) => f.feature === "export")!;
  expect(exportF.adoptionRate).toBe(0.1666666667);
  expect(exportF.lowAdoption).toBe(true);

  // Invalid threshold rejected.
  const bad = await request.post(`${API}/projects/${projectId}/metrics/${metricId}/adoption`, {
    headers: owner,
    data: { lowAdoptionThreshold: 2 },
  });
  expect(bad.status(), "out-of-range threshold rejected").toBe(400);

  // Saved ENGAGEMENT analysis runs through the analyses endpoint.
  const saved = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/analyses`, {
      headers: owner,
      data: {
        title: "Feature adoption Jan–Feb",
        kind: "ENGAGEMENT",
        spec: { metricId, eligibleEvent: "signed_up", grain: "MONTH" },
      },
    }),
  );
  const run = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/analyses/${saved.id as string}/run`,
      { headers: owner, data: {} },
    ),
  );
  expect((run.features as FeatureRow[]).find((f) => f.feature === "search")!.adoptionRate).toBe(
    0.5,
  );

  // UI panel.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Feature adoption")).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Adoption grain").selectOption("MONTH");
  await page.getByRole("button", { name: "Run adoption", exact: true }).click({ timeout: 20_000 });
  const adoptionResult = page.getByLabel("Adoption result");
  await expect(adoptionResult).toContainText("search", { timeout: 20_000 });
  await expect(adoptionResult).toContainText("50%");
  await expect(adoptionResult).toContainText("Eligible subjects 6");
});

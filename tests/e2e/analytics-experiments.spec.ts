import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.15: experiments — lifecycle CRUD with frozen
 * plans, guarded forward-only transitions (409 on skips and
 * stale status), variant result import validation, and the
 * experiments panel.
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

test("experiments: lifecycle guards, result import, panel", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-experiments-${stamp}@example.com`;
  const wsName = `Analytics Experiments WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Experiments User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Experiments Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Experiments Project").first()).toBeVisible({ timeout: 15_000 });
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
        key: "activation_rate",
        name: "Activation Rate",
        definition: "Seven-day activation rate.",
        aggregation: "RATIO",
      },
    }),
  );
  const metricId = metric.id as string;

  const variants = [
    { key: "control", name: "Control" },
    { key: "treatment", name: "Treatment" },
  ];
  const created = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments`, {
      headers: owner,
      data: {
        key: "onboarding_v2",
        name: "Onboarding v2",
        hypothesis: "Simplified onboarding lifts activation.",
        variants,
        controlKey: "control",
        primaryMetricId: metricId,
        plannedSampleSize: 2940,
      },
    }),
  );
  const expId = created.id as string;
  expect(created.status).toBe("DRAFT");
  expect(created.controlKey).toBe("control");
  expect(created.plannedSampleSize).toBe(2940);

  // Duplicate key conflicts; unknown control variant rejected;
  // unknown primary metric rejected.
  const dup = await request.post(`${API}/projects/${projectId}/analytics/experiments`, {
    headers: owner,
    data: { key: "onboarding_v2", name: "Dup", hypothesis: "h", variants },
  });
  expect(dup.status(), "duplicate experiment key").toBe(409);
  const badControl = await request.post(`${API}/projects/${projectId}/analytics/experiments`, {
    headers: owner,
    data: { key: "bad_control", name: "Bad", hypothesis: "h", variants, controlKey: "nope" },
  });
  expect(badControl.status(), "unknown controlKey").toBe(400);
  const badMetric = await request.post(`${API}/projects/${projectId}/analytics/experiments`, {
    headers: owner,
    data: {
      key: "bad_metric",
      name: "Bad",
      hypothesis: "h",
      variants,
      primaryMetricId: "missing-metric-id",
    },
  });
  expect(badMetric.status(), "unknown primary metric").toBe(400);

  // Lifecycle: DRAFT→RUNNING skip rejected; DRAFT→PLANNED→RUNNING ok;
  // stale expectedStatus rejected.
  const skip = await request.post(
    `${API}/projects/${projectId}/analytics/experiments/${expId}/transition`,
    { headers: owner, data: { toStatus: "RUNNING", expectedStatus: "DRAFT" } },
  );
  expect(skip.status(), "DRAFT cannot skip to RUNNING").toBe(409);
  const planned = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments/${expId}/transition`, {
      headers: owner,
      data: { toStatus: "PLANNED", expectedStatus: "DRAFT" },
    }),
  );
  expect(planned.status).toBe("PLANNED");
  const stale = await request.post(
    `${API}/projects/${projectId}/analytics/experiments/${expId}/transition`,
    { headers: owner, data: { toStatus: "RUNNING", expectedStatus: "DRAFT" } },
  );
  expect(stale.status(), "stale expectedStatus rejected").toBe(409);
  const running = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments/${expId}/transition`, {
      headers: owner,
      data: { toStatus: "RUNNING", expectedStatus: "PLANNED" },
    }),
  );
  expect(running.status).toBe("RUNNING");

  // Result import: valid variants accepted, unknown variant rejected.
  const controlResult = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments/${expId}/results`, {
      headers: owner,
      data: { variantKey: "control", sampleSize: 1000, numerator: 200, value: 0.2 },
    }),
  );
  expect(controlResult.variantKey).toBe("control");
  const badVariant = await request.post(
    `${API}/projects/${projectId}/analytics/experiments/${expId}/results`,
    { headers: owner, data: { variantKey: "nope", sampleSize: 10, value: 0.5 } },
  );
  expect(badVariant.status(), "unknown variant result").toBe(400);
  const results = await readJson(
    await request.get(`${API}/projects/${projectId}/analytics/experiments/${expId}/results`, {
      headers: owner,
    }),
  );
  expect(Array.isArray(results) ? results.length : (results as Json[]).length).toBeGreaterThan(0);

  // UI panel: create via form, experiment appears in the list.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Experiments")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Experiment list")).toContainText("Onboarding v2", {
    timeout: 20_000,
  });
});

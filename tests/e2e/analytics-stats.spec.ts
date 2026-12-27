import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.16: statistical evaluation — the blueprint
 * 20%-vs-23% example is INCONCLUSIVE (CI straddles zero),
 * a clear 20%-vs-30% effect is POSITIVE, evaluations without
 * both variants' results are rejected, saved EXPERIMENT
 * analyses run, and the panel shows the verdict.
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

test("stats: inconclusive blueprint example, positive clear effect, saved run, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-stats-${stamp}@example.com`;
  const wsName = `Analytics Stats WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Stats User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Stats Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Stats Project").first()).toBeVisible({ timeout: 15_000 });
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
  const experiment = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments`, {
      headers: owner,
      data: {
        key: "onboarding_v2",
        name: "Onboarding v2",
        hypothesis: "Simplified onboarding lifts activation.",
        variants,
        controlKey: "control",
        primaryMetricId: metricId,
      },
    }),
  );
  const expId = experiment.id as string;

  // Evaluating without results is rejected.
  const early = await request.post(
    `${API}/projects/${projectId}/analytics/experiments/${expId}/evaluate`,
    { headers: owner, data: {} },
  );
  expect(early.status(), "evaluation needs both variants' results").toBe(400);

  const record = async (variantKey: string, numerator: number, sampleSize: number) =>
    readJson(
      await request.post(`${API}/projects/${projectId}/analytics/experiments/${expId}/results`, {
        headers: owner,
        data: { variantKey, numerator, sampleSize, value: numerator / sampleSize },
      }),
    );
  await record("control", 200, 1000);
  await record("treatment", 230, 1000);

  const inconclusive = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments/${expId}/evaluate`, {
      headers: owner,
      data: {},
    }),
  );
  expect(inconclusive.verdict).toBe("INCONCLUSIVE");
  expect(inconclusive.absDifference as number).toBeCloseTo(0.03, 6);
  expect(inconclusive.ciLower as number).toBeLessThan(0);
  expect(inconclusive.ciUpper as number).toBeGreaterThan(0);
  expect(inconclusive.pValue as number).toBeGreaterThan(0.09);
  expect(inconclusive.pValue as number).toBeLessThan(0.12);
  expect((inconclusive.warnings as string[]).some((w) => w.includes("includes zero"))).toBeTruthy();

  // Clear effect with a newer treatment result.
  await record("treatment", 300, 1000);
  const positive = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments/${expId}/evaluate`, {
      headers: owner,
      data: { minimumPracticalEffectAbs: 0.05 },
    }),
  );
  expect(positive.verdict).toBe("POSITIVE");
  expect(positive.statisticallySignificant).toBe(true);
  expect(positive.practicallyImportant).toBe(true);

  // Saved EXPERIMENT analysis runs through the analyses endpoint.
  const saved = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/analyses`, {
      headers: owner,
      data: {
        title: "Onboarding evaluation",
        kind: "EXPERIMENT",
        spec: { experimentId: expId, treatmentVariantKey: "treatment" },
      },
    }),
  );
  const run = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/analyses/${saved.id as string}/run`,
      { headers: owner, data: {} },
    ),
  );
  expect(run.verdict).toBe("POSITIVE");

  // UI panel evaluation.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Experiments")).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("button", { name: "Evaluate treatment vs control", exact: true })
    .click({ timeout: 20_000 });
  const evaluation = page.getByLabel("Experiment evaluation");
  await expect(evaluation).toContainText("Verdict: POSITIVE", { timeout: 20_000 });
});

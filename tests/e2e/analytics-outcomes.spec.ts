import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.18: decision-to-outcome — a linked decision is
 * classified against baseline/current windows and an explicit
 * target, unknown decisions are rejected, empty current
 * windows are MEASUREMENT_PENDING, saved OUTCOME analyses
 * run, and the panel renders the verdict with limitations.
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

test("outcomes: target classification, pending, saved OUTCOME run, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-outcomes-${stamp}@example.com`;
  const wsName = `Analytics Outcomes WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Outcomes User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Outcomes Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Outcomes Project").first()).toBeVisible({ timeout: 15_000 });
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
        key: "activation_events",
        name: "Activation Events",
        definition: "Daily activation events.",
        aggregation: "SUM",
      },
    }),
  );
  const metricId = metric.id as string;
  for (const [periodStart, value] of [
    ["2026-01-05T00:00:00.000Z", 10],
    ["2026-01-06T00:00:00.000Z", 10],
    ["2026-02-05T00:00:00.000Z", 30],
  ] as Array<[string, number]>) {
    await readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
        headers: owner,
        data: { periodStart, value, dimensions: { subject: "u1" } },
      }),
    );
  }

  const decisionRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Simplify onboarding",
      question: "Should onboarding be simplified?",
      choice: "Yes — ship the simplified flow",
    },
  });
  expect(decisionRes.status(), "decision created").toBe(201);
  const decision = (await decisionRes.json()) as { id: string };
  const decisionId = decision.id;

  const outcomeInput = {
    decisionEntityId: decisionId,
    metricId,
    baselinePeriodStart: "2026-01-01T00:00:00.000Z",
    baselinePeriodEnd: "2026-01-31T00:00:00.000Z",
    currentPeriodStart: "2026-02-01T00:00:00.000Z",
    currentPeriodEnd: "2026-02-28T00:00:00.000Z",
    desiredDirection: "INCREASE",
    targetValue: 25,
  };
  const review = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/outcomes`, {
      headers: owner,
      data: outcomeInput,
    }),
  );
  expect(review.verdict).toBe("TARGET_ACHIEVED");
  expect(review.baselineValue).toBe(20);
  expect(review.currentValue).toBe(30);
  expect(review.deltaPct).toBe(50);
  expect((review.limitations as string[]).join(" ")).toContain("does not prove");

  // Unknown decision rejected.
  const bad = await request.post(`${API}/projects/${projectId}/analytics/outcomes`, {
    headers: owner,
    data: { ...outcomeInput, decisionEntityId: "missing-decision" },
  });
  expect(bad.status(), "unknown decision rejected").toBe(400);

  // Empty current window → MEASUREMENT_PENDING.
  const pending = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/outcomes`, {
      headers: owner,
      data: {
        ...outcomeInput,
        currentPeriodStart: "2026-03-01T00:00:00.000Z",
        currentPeriodEnd: "2026-03-31T00:00:00.000Z",
      },
    }),
  );
  expect(pending.verdict).toBe("MEASUREMENT_PENDING");

  // Saved OUTCOME analysis runs through the analyses endpoint.
  const saved = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/analyses`, {
      headers: owner,
      data: { title: "Onboarding outcome", kind: "OUTCOME", spec: outcomeInput },
    }),
  );
  const run = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/analyses/${saved.id as string}/run`,
      { headers: owner, data: {} },
    ),
  );
  expect(run.verdict).toBe("TARGET_ACHIEVED");

  // UI panel.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Decision outcomes")).toBeVisible({ timeout: 20_000 });
  await fillSettled(page.getByLabel("Outcome decision ID"), decisionId);
  await fillSettled(page.getByLabel("Outcome target value"), "25");
  await page
    .getByRole("button", { name: "Create outcome review", exact: true })
    .click({ timeout: 20_000 });
  const outcomeResult = page.getByLabel("Outcome review result");
  await expect(outcomeResult).toContainText("Verdict: TARGET_ACHIEVED", { timeout: 20_000 });
});

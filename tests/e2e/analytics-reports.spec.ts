import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.21: cross-studio reports — analytics findings
 * become connected DRAFT artifacts (document / presentation /
 * task) with embedded lineage; drafts never auto-approve or
 * mutate decisions.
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

test("reports: outcome doc, investigation task, presentation draft, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-reports-${stamp}@example.com`;
  const wsName = `Analytics Reports WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Reports User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Reports Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Reports Project").first()).toBeVisible({ timeout: 15_000 });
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

  const review = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/outcomes`, {
      headers: owner,
      data: {
        decisionEntityId: decision.id,
        metricId,
        baselinePeriodStart: "2026-01-01T00:00:00.000Z",
        baselinePeriodEnd: "2026-01-31T00:00:00.000Z",
        currentPeriodStart: "2026-02-01T00:00:00.000Z",
        currentPeriodEnd: "2026-02-28T00:00:00.000Z",
        desiredDirection: "INCREASE",
        targetValue: 25,
      },
    }),
  );
  const reviewId = review.id as string;

  // 1) Outcome review → DRAFT document with lineage in content.
  const outcomeReport = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/reports`, {
      headers: owner,
      data: { kind: "OUTCOME_REVIEW", sourceEntityId: reviewId },
    }),
  );
  expect(outcomeReport.artifactType).toBe("DOCUMENT");
  expect(outcomeReport.status).toBe("DRAFT");
  expect((outcomeReport.lineage as string[]).join(" ")).toContain(`decision:${decision.id}`);
  const doc = await readJson(
    await request.get(`${API}/documents/${outcomeReport.artifactId as string}`, {
      headers: owner,
    }),
  );
  expect(doc.status).toBe("DRAFT");
  expect(String(doc.content)).toContain(`outcome_review:${reviewId}`);
  expect(String(doc.content)).toContain("TARGET_ACHIEVED");

  // 2) Alert event → investigation task.
  const rule = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/alert-rules`, {
      headers: owner,
      data: { metricId, title: "Activation spike", operator: "GT", threshold: 25, windowDays: 7 },
    }),
  );
  const evaluated = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/alert-rules/${rule.id as string}/evaluate`,
      { headers: owner, data: {} },
    ),
  );
  const eventId = (evaluated.event as Json).id as string;
  const taskReport = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/reports`, {
      headers: owner,
      data: { kind: "INVESTIGATION_TASK", sourceEntityId: eventId },
    }),
  );
  expect(taskReport.artifactType).toBe("TASK");
  expect((taskReport.lineage as string[]).join(" ")).toContain(`alert_event:${eventId}`);
  const task = await readJson(
    await request.get(`${API}/tasks/${taskReport.artifactId as string}`, { headers: owner }),
  );
  expect(String(task.description)).toContain(`alert_event:${eventId}`);

  // 3) Metric → executive presentation draft.
  const deckReport = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/reports`, {
      headers: owner,
      data: { kind: "EXECUTIVE_PRESENTATION", sourceEntityId: metricId },
    }),
  );
  expect(deckReport.artifactType).toBe("PRESENTATION");
  expect(deckReport.status).toBe("DRAFT");

  // Unknown source rejected.
  const bad = await request.post(`${API}/projects/${projectId}/analytics/reports`, {
    headers: owner,
    data: { kind: "OUTCOME_REVIEW", sourceEntityId: "missing-review" },
  });
  expect(bad.status(), "unknown source rejected").toBe(404);

  // UI panel: draft an investigation task from the alert event.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Cross-studio reports")).toBeVisible({ timeout: 20_000 });
  await fillSettled(page.getByLabel("Report source entity ID"), eventId);
  await fillSettled(page.getByLabel("Report title"), "UI investigation follow-up");
  await page.getByRole("button", { name: "Draft report", exact: true }).click({ timeout: 20_000 });
  await expect(page.getByLabel("Report artifact result")).toContainText("task", {
    timeout: 20_000,
  });
});

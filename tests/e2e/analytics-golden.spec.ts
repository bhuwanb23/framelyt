import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.24 golden validation — blueprint §28 CRM
 * Onboarding Redesign scenario over a controlled synthetic
 * dataset (test data only), steps 1–14:
 * define → import → calculate → visualize → analyze →
 * experiment → ask AI → connect → outcome → learning →
 * report → monitor → security → recovery.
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

test("golden: CRM onboarding redesign end-to-end (steps 1-14)", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-golden-${stamp}@example.com`;
  const wsName = `Analytics Golden WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Golden User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Golden CRM Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Golden CRM Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  // Step 1 — Define MET-001 Seven-Day Activation Rate.
  const metric = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics`, {
      headers: owner,
      data: {
        key: "seven_day_activation_rate",
        name: "MET-001: Seven-Day Activation Rate",
        definition: "Share of new signups activated within seven days (synthetic test data).",
        aggregation: "RATIO",
        numeratorDefinition: "New signups completing onboarding within 7 days.",
        denominatorDefinition: "New signups created in the period.",
        populationDefinition: "New workspace signups (synthetic cohort).",
        sourceKind: "IMPORT",
      },
    }),
  );
  const metricId = metric.id as string;
  expect(metric.key).toBe("seven_day_activation_rate");
  expect(metric.definitionVersion).toBe(1);
  expect(metric.aggregation).toBe("RATIO");

  // Step 2 — Import synthetic events (duplicates handled).
  const rows: string[] = ["period_start,value,numerator,denominator,dim_plan"];
  for (let day = 1; day <= 7; day++) {
    rows.push(`2026-01-0${day}T00:00:00.000Z,0.2,20,100,${day % 2 === 0 ? "free" : "pro"}`);
  }
  for (let day = 1; day <= 7; day++) {
    rows.push(`2026-02-0${day}T00:00:00.000Z,0.3,30,100,${day % 2 === 0 ? "free" : "pro"}`);
  }
  rows.push("2026-01-01T00:00:00.000Z,0.2,20,100,pro"); // duplicate period
  const csv = rows.join("\n");
  const imported = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/import`, {
      headers: owner,
      data: { format: "CSV", content: csv },
    }),
  );
  expect(imported.acceptedCount).toBe(14);
  expect(imported.rejectedCount).toBeGreaterThanOrEqual(1);
  expect(String(imported.contentHash)).toHaveLength(64);

  // Step 3 — Calculate: baseline 0.20, current 0.30, reproducible.
  const baseline = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/calculate`, {
      headers: owner,
      data: { from: "2026-01-01T00:00:00.000Z", to: "2026-01-31T00:00:00.000Z" },
    }),
  );
  expect(baseline.value as number).toBeCloseTo(0.2, 6);
  expect(baseline.numerator as number).toBe(140);
  expect(baseline.denominator as number).toBe(700);
  const current = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/calculate`, {
      headers: owner,
      data: { from: "2026-02-01T00:00:00.000Z", to: "2026-02-28T00:00:00.000Z" },
    }),
  );
  expect(current.value as number).toBeCloseTo(0.3, 6);
  const baselineAgain = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/calculate`, {
      headers: owner,
      data: { from: "2026-01-01T00:00:00.000Z", to: "2026-01-31T00:00:00.000Z" },
    }),
  );
  expect(baselineAgain).toEqual(baseline);

  // Step 4 — Visualize: dashboard bound to MET-001.
  const dashboard = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/dashboards`, {
      headers: owner,
      data: {
        title: "CRM Activation Overview",
        widgets: [
          { id: "kpi", kind: "KPI_CARD", metricId, title: "Activation latest" },
          { id: "line", kind: "LINE_CHART", metricId, title: "Activation trend" },
        ],
      },
    }),
  );
  expect(dashboard.id).toBeTruthy();
  const inspector = await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${metricId}/inspector`, {
      headers: owner,
    }),
  );
  expect(typeof (inspector.quality as Json).freshness).toBe("string");

  // Step 5 — Analyze: segment breakdown + period comparison inputs.
  const segmented = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/query`, {
      headers: owner,
      data: { metricId, segmentBy: "plan" },
    }),
  );
  expect((segmented.segments as unknown[]).length).toBe(2);

  // Step 8 (setup) — Connect: the onboarding decision.
  const decisionRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "CRM Onboarding Redesign",
      question: "Does the redesigned onboarding improve seven-day activation?",
      choice: "Ship the redesigned onboarding flow",
    },
  });
  expect(decisionRes.status(), "decision created").toBe(201);
  const decision = (await decisionRes.json()) as { id: string };

  // Step 6 — Experiment evaluation with uncertainty (20% vs 23%, n=1000).
  const experiment = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments`, {
      headers: owner,
      data: {
        key: "crm_onboarding_v2",
        name: "CRM Onboarding v2",
        hypothesis: "Redesigned onboarding lifts seven-day activation.",
        variants: [
          { key: "control", name: "Control" },
          { key: "treatment", name: "Treatment" },
        ],
        controlKey: "control",
        primaryMetricId: metricId,
        plannedSampleSize: 2940,
      },
    }),
  );
  const expId = experiment.id as string;
  await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments/${expId}/transition`, {
      headers: owner,
      data: { toStatus: "PLANNED", expectedStatus: "DRAFT" },
    }),
  );
  await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments/${expId}/transition`, {
      headers: owner,
      data: { toStatus: "RUNNING", expectedStatus: "PLANNED" },
    }),
  );
  for (const [variantKey, numerator] of [
    ["control", 200],
    ["treatment", 230],
  ] as Array<[string, number]>) {
    await readJson(
      await request.post(`${API}/projects/${projectId}/analytics/experiments/${expId}/results`, {
        headers: owner,
        data: { variantKey, numerator, sampleSize: 1000, value: numerator / 1000 },
      }),
    );
  }
  const evaluation = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/experiments/${expId}/evaluate`, {
      headers: owner,
      data: {},
    }),
  );
  expect(evaluation.verdict).toBe("INCONCLUSIVE");
  expect(evaluation.ciLower as number).toBeLessThan(0);
  expect(evaluation.ciUpper as number).toBeGreaterThan(0);
  expect(typeof evaluation.effectSizeH).toBe("number");

  // Step 7 — Ask AI: grounded, evidence-backed, no causal overclaim.
  const answer = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/agent/ask`, {
      headers: owner,
      data: {
        question: "Did the onboarding redesign improve activation?",
        metricId,
      },
    }),
  );
  expect(answer.grounded).toBe(true);
  expect((answer.evidence as unknown[]).length).toBeGreaterThanOrEqual(1);
  expect((answer.answer as string).toLowerCase()).not.toContain("caused");

  // Step 9 — Outcome review against the decision + success metric.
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
        targetValue: 0.25,
      },
    }),
  );
  expect(review.verdict).toBe("TARGET_ACHIEVED");
  expect(review.deltaPct as number).toBeCloseTo(50, 1);
  expect((review.limitations as string[]).join(" ")).toContain("does not prove");

  // Step 10 — Record + approve the learning with lineage.
  const learning = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/learnings`, {
      headers: owner,
      data: {
        title: "Activation rose after redesign; causality unproven",
        conclusion: "Activation moved 0.20 → 0.30 after launch; experiment CI still includes zero.",
        hypothesis: "Simplified onboarding lifts activation.",
        observedResult: "Baseline 0.20, current 0.30 (+50%); experiment 20% vs 23% inconclusive.",
        confidence: "MEDIUM",
        decisionEntityId: decision.id,
        metricEntityId: metricId,
        evidenceEntityIds: [decision.id],
        outcomeReviewId: review.id as string,
        experimentId: expId,
      },
    }),
  );
  const approved = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/learnings/${learning.id as string}/approve`,
      { headers: owner, data: {} },
    ),
  );
  expect(approved.status).toBe("ACTIVE");
  expect(approved.decisionEntityId).toBe(decision.id);

  // Step 11 — Executive presentation draft with lineage.
  const deckReport = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/reports`, {
      headers: owner,
      data: { kind: "EXECUTIVE_PRESENTATION", sourceEntityId: metricId },
    }),
  );
  expect(deckReport.artifactType).toBe("PRESENTATION");
  expect(deckReport.status).toBe("DRAFT");

  // Step 12 — Monitor: alert triggers once, re-evaluation dedupes.
  const rule = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/alert-rules`, {
      headers: owner,
      data: {
        metricId,
        title: "Activation above target",
        operator: "GT",
        threshold: 0.25,
        windowDays: 7,
      },
    }),
  );
  const firstEval = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/alert-rules/${rule.id as string}/evaluate`,
      { headers: owner, data: {} },
    ),
  );
  expect(firstEval.triggered).toBe(true);
  expect(firstEval.deduped).toBe(false);
  const secondEval = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/alert-rules/${rule.id as string}/evaluate`,
      { headers: owner, data: {} },
    ),
  );
  expect(secondEval.deduped).toBe(true);
  const events = (await readJson(
    await request.get(`${API}/projects/${projectId}/analytics/alert-events`, { headers: owner }),
  )) as unknown as Json[];
  expect(events.filter((e) => e.alertRuleId === (rule.id as string))).toHaveLength(1);

  // Step 13 — Security: outsider denied, nothing exposed.
  const outsiderSignup = await request.post(`${API}/auth/sign-up/email`, {
    data: {
      name: "Golden Outsider",
      email: `analytics-golden-outsider-${stamp}@example.com`,
      password: "TestPass123!",
    },
  });
  expect(outsiderSignup.ok(), "outsider signup").toBeTruthy();
  const outsiderCookie = (outsiderSignup.headers()["set-cookie"] ?? "")
    .split(",")
    .map((part) => part.trim().split(";")[0])
    .filter((part) => part.includes("="))
    .join("; ");
  const outsider: Hdrs = { Cookie: outsiderCookie };
  const deniedList = await request.get(`${API}/projects/${projectId}/metrics`, {
    headers: outsider,
  });
  expect([403, 404]).toContain(deniedList.status());
  const deniedExport = await request.get(
    `${API}/projects/${projectId}/metrics/${metricId}/export`,
    { headers: outsider },
  );
  expect([403, 404]).toContain(deniedExport.status());

  // Step 14 — Recovery: interrupted-import retry adds zero duplicates.
  const retry = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/import`, {
      headers: owner,
      data: { format: "CSV", content: csv },
    }),
  );
  expect(retry.deduplicated).toBe(true);
  expect(retry.importId).toBe(imported.importId);
  const measurements = (await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
      headers: owner,
    }),
  )) as unknown as Json[];
  expect(measurements).toHaveLength(14);

  // Timeline ties the scenario together.
  const timeline = (await readJson(
    await request.get(`${API}/projects/${projectId}/analytics/timeline`, { headers: owner }),
  )) as unknown as Json[];
  const kinds = timeline.map((t) => t.kind as string);
  expect(kinds).toContain("DECISION");
  expect(kinds).toContain("EXPERIMENT");
  expect(kinds).toContain("OUTCOME_REVIEW");
  expect(kinds).toContain("LEARNING");
});

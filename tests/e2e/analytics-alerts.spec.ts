import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.20: monitoring & alerts — deterministic
 * evaluation (GT trigger, LT no-trigger, MISSING_DATA),
 * dedupe on re-evaluation, acknowledgement lifecycle,
 * and the alerts panel.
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

test("alerts: evaluate/dedupe/ack lifecycle, missing-data rule, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-alerts-${stamp}@example.com`;
  const wsName = `Analytics Alerts WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Alerts User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Alerts Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Alerts Project").first()).toBeVisible({ timeout: 15_000 });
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
    ["2026-01-06T00:00:00.000Z", 30],
  ] as Array<[string, number]>) {
    await readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
        headers: owner,
        data: { periodStart, value, dimensions: { subject: "u1" } },
      }),
    );
  }

  // GT 25 rule: latest value 30 breaches.
  const gtRule = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/alert-rules`, {
      headers: owner,
      data: { metricId, title: "Activation spike", operator: "GT", threshold: 25, windowDays: 7 },
    }),
  );
  const gtRuleId = gtRule.id as string;
  expect(gtRule.status).toBe("ACTIVE");
  expect(gtRule.cooldownHours).toBe(24);

  const eval1 = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/alert-rules/${gtRuleId}/evaluate`, {
      headers: owner,
      data: {},
    }),
  );
  expect(eval1.triggered).toBe(true);
  expect(eval1.deduped).toBe(false);
  expect(eval1.observedValue).toBe(30);
  const eventId = (eval1.event as Json).id as string;

  // Re-evaluation of the same period dedupes — no second event.
  const eval2 = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/alert-rules/${gtRuleId}/evaluate`, {
      headers: owner,
      data: {},
    }),
  );
  expect(eval2.triggered).toBe(true);
  expect(eval2.deduped).toBe(true);
  expect((eval2.event as Json).id).toBe(eventId);

  const eventsAfterDedupe = (await readJson(
    await request.get(`${API}/projects/${projectId}/analytics/alert-events`, { headers: owner }),
  )) as unknown as Json[];
  expect(eventsAfterDedupe.filter((e) => e.alertRuleId === gtRuleId)).toHaveLength(1);

  // LT 25 rule: latest 30 does not breach.
  const ltRule = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/alert-rules`, {
      headers: owner,
      data: { metricId, title: "Activation dip", operator: "LT", threshold: 25, windowDays: 7 },
    }),
  );
  const evalLt = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/alert-rules/${ltRule.id as string}/evaluate`,
      { headers: owner, data: {} },
    ),
  );
  expect(evalLt.triggered).toBe(false);
  expect(evalLt.event).toBeNull();

  // MISSING_DATA rule consumes the quality report on a gapped metric
  // (Jan 1 and Jan 10 observed; Jan 2–9 missing).
  const gapped = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics`, {
      headers: owner,
      data: {
        key: "gapped_events",
        name: "Gapped Events",
        definition: "Daily events with an internal gap.",
        aggregation: "SUM",
      },
    }),
  );
  const gappedId = gapped.id as string;
  for (const [periodStart, value] of [
    ["2026-01-01T00:00:00.000Z", 5],
    ["2026-01-10T00:00:00.000Z", 5],
  ] as Array<[string, number]>) {
    await readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${gappedId}/measurements`, {
        headers: owner,
        data: { periodStart, value, dimensions: { subject: "u1" } },
      }),
    );
  }
  const missingRule = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/alert-rules`, {
      headers: owner,
      data: {
        metricId: gappedId,
        title: "Data gaps",
        operator: "MISSING_DATA",
        threshold: 0,
        windowDays: 7,
      },
    }),
  );
  const evalMissing = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/alert-rules/${missingRule.id as string}/evaluate`,
      { headers: owner, data: {} },
    ),
  );
  expect(evalMissing.triggered).toBe(true);

  // Acknowledge: first succeeds, second conflicts.
  const acked = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/alert-events/${eventId}/acknowledge`,
      {
        headers: owner,
        data: {},
      },
    ),
  );
  expect(acked.acknowledgedAt).toBeTruthy();
  const ackAgain = await request.post(
    `${API}/projects/${projectId}/analytics/alert-events/${eventId}/acknowledge`,
    { headers: owner, data: {} },
  );
  expect(ackAgain.status(), "double acknowledge conflicts").toBe(409);

  // Unknown metric rejected at rule creation.
  const badRule = await request.post(`${API}/projects/${projectId}/analytics/alert-rules`, {
    headers: owner,
    data: { metricId: "missing-metric", title: "Bad", operator: "GT", threshold: 1, windowDays: 7 },
  });
  expect(badRule.status(), "unknown metric rejected").toBe(404);

  // UI panel: create a rule, evaluate it, see the result line.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Monitoring alerts")).toBeVisible({ timeout: 20_000 });
  await fillSettled(page.getByLabel("Alert rule title"), "UI spike watch");
  await page
    .getByRole("button", { name: "Create alert rule", exact: true })
    .click({ timeout: 20_000 });
  const ruleList = page.getByLabel("Alert rule list");
  await expect(ruleList).toContainText("UI spike watch", { timeout: 20_000 });
  await ruleList.getByRole("button", { name: "Evaluate", exact: true }).first().click();
  await expect(page.getByLabel("Alert evaluation result")).toContainText("triggered", {
    timeout: 20_000,
  });
});

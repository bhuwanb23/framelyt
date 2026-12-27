import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.17: AI analytics agent — tool execution is
 * permission-scoped, answers are composed from tool evidence
 * (grounded=true under the fake provider), causal phrasing is
 * absent, and the panel renders evidence-backed answers.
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

test("agent: tools execute with permission, answers grounded, panel renders", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-agent-${stamp}@example.com`;
  const wsName = `Analytics Agent WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Agent User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Agent Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Agent Project").first()).toBeVisible({ timeout: 15_000 });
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
        definition: "Activation events per day.",
        aggregation: "SUM",
      },
    }),
  );
  const metricId = metric.id as string;
  for (const [periodStart, value] of [
    ["2026-01-05T00:00:00.000Z", 10],
    ["2026-01-06T00:00:00.000Z", 20],
    ["2026-01-07T00:00:00.000Z", 30],
  ] as Array<[string, number]>) {
    await readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
        headers: owner,
        data: { periodStart, value, dimensions: { subject: "u1" } },
      }),
    );
  }

  // Direct tool execution.
  const listed = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/agent/tools/execute`, {
      headers: owner,
      data: { tool: "analytics.list_metrics", arguments: {} },
    }),
  );
  const listedMetrics = listed.metrics as Array<{ key: string }>;
  expect(listedMetrics.some((m) => m.key === "activation_events")).toBeTruthy();

  const badTool = await request.post(`${API}/projects/${projectId}/analytics/agent/tools/execute`, {
    headers: owner,
    data: { tool: "analytics.get_metric", arguments: { metricId: "missing-id" } },
  });
  expect(badTool.status(), "unknown metric tool arg").toBe(400);

  // Unauthenticated ask is denied.
  const anon = await request.post(`${API}/projects/${projectId}/analytics/agent/ask`, {
    data: { question: "How did activation change?" },
  });
  expect(anon.ok()).toBeFalsy();

  // Agent ask: query + quality evidence, grounded, no causal claim.
  const answer = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/agent/ask`, {
      headers: owner,
      data: { question: "Why did Activation Events change? Show the trend.", metricId },
    }),
  );
  expect(answer.grounded).toBe(true);
  expect(answer.provider).toBe("template");
  const toolsUsed = answer.toolsUsed as string[];
  expect(toolsUsed).toContain("analytics.query_metric");
  expect(toolsUsed).toContain("analytics.inspect_data_quality");
  expect(answer.answer as string).toContain("Activation Events");
  expect(answer.answer as string).toContain("30");
  expect((answer.answer as string).toLowerCase()).not.toContain("caused");
  const evidence = answer.evidence as Array<{ tool: string; numbers: number[] }>;
  expect(evidence.find((e) => e.tool === "analytics.query_metric")!.numbers).toContain(30);

  // Retention intent routes to the retention tool.
  const retention = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/agent/ask`, {
      headers: owner,
      data: { question: "Show cohort retention for Activation Events", metricId },
    }),
  );
  expect(retention.toolsUsed as string[]).toContain("analytics.analyze_retention");

  // UI panel.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("AI analytics agent")).toBeVisible({ timeout: 20_000 });
  await fillSettled(page.getByLabel("Analytics question"), "How did Activation Events change?");
  await page.getByRole("button", { name: "Ask agent", exact: true }).click({ timeout: 20_000 });
  const agentAnswer = page.getByLabel("Agent answer");
  await expect(agentAnswer).toContainText("Activation Events", { timeout: 20_000 });
  await expect(agentAnswer).toContainText("analytics.query_metric");
});

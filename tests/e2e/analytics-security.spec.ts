import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.23: security/performance/reliability — outsider
 * denied across new analytics routes, authorized CSV export,
 * and idempotent-import safe retry (zero duplicate rows).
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

function denied(status: number, label: string): void {
  expect([403, 404], `${label} denied for outsider (got ${status})`).toContain(status);
}

test("security: outsider sweep, member CSV export, idempotent import retry", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-security-${stamp}@example.com`;
  const wsName = `Analytics Security WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Security Owner");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Security Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Security Project").first()).toBeVisible({ timeout: 15_000 });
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

  // --- Idempotent import: retry writes zero duplicates. ---
  const csv = [
    "period_start,value,subject",
    "2026-01-05T00:00:00.000Z,10,u1",
    "2026-01-06T00:00:00.000Z,30,u1",
  ].join("\n");
  const first = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/import`, {
      headers: owner,
      data: { format: "CSV", content: csv },
    }),
  );
  expect(first.acceptedCount).toBe(2);
  expect(first.deduplicated).toBe(false);

  const retry = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/import`, {
      headers: owner,
      data: { format: "CSV", content: csv },
    }),
  );
  expect(retry.deduplicated).toBe(true);
  expect(retry.importId).toBe(first.importId);

  const measurements = (await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
      headers: owner,
    }),
  )) as unknown as Json[];
  expect(measurements).toHaveLength(2);

  // --- Authorized CSV export for the member/owner. ---
  const exportRes = await request.get(`${API}/projects/${projectId}/metrics/${metricId}/export`, {
    headers: owner,
  });
  expect(exportRes.ok()).toBeTruthy();
  expect(exportRes.headers()["content-type"]).toContain("text/csv");
  const csvText = await exportRes.text();
  expect(csvText).toContain("periodStart,periodEnd,value");
  expect(csvText).toContain("2026-01-05");
  expect(csvText).toContain(",30,");

  // Fixtures for the outsider sweep.
  const rule = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/alert-rules`, {
      headers: owner,
      data: { metricId, title: "Spike watch", operator: "GT", threshold: 25, windowDays: 7 },
    }),
  );
  const learning = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/learnings`, {
      headers: owner,
      data: { title: "Sec learning", conclusion: "x", metricEntityId: metricId },
    }),
  );
  const saved = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/analyses`, {
      headers: owner,
      data: {
        title: "Activation by subject",
        kind: "QUERY",
        spec: { metricId, segmentBy: "subject" },
      },
    }),
  );

  // --- Outsider account (no workspace membership). ---
  const outsiderSignup = await request.post(`${API}/auth/sign-up/email`, {
    data: {
      name: "Outsider",
      email: `analytics-outsider-${stamp}@example.com`,
      password: "TestPass123!",
    },
  });
  expect(outsiderSignup.ok(), "outsider signup").toBeTruthy();
  const setCookie = outsiderSignup.headers()["set-cookie"] ?? "";
  const outsiderCookie = setCookie
    .split(",")
    .map((part) => part.trim().split(";")[0])
    .filter((part) => part.includes("="))
    .join("; ");
  expect(outsiderCookie).toBeTruthy();
  const outsider: Hdrs = { Cookie: outsiderCookie };

  denied(
    (await request.get(`${API}/projects/${projectId}/metrics`, { headers: outsider })).status(),
    "list metrics",
  );
  denied(
    (
      await request.get(`${API}/projects/${projectId}/metrics/${metricId}/export`, {
        headers: outsider,
      })
    ).status(),
    "csv export",
  );
  denied(
    (
      await request.post(`${API}/projects/${projectId}/analytics/reports`, {
        headers: outsider,
        data: { kind: "INVESTIGATION_TASK", sourceEntityId: "missing" },
      })
    ).status(),
    "draft report",
  );
  denied(
    (
      await request.post(
        `${API}/projects/${projectId}/analytics/alert-rules/${rule.id as string}/evaluate`,
        { headers: outsider, data: {} },
      )
    ).status(),
    "evaluate alert",
  );
  denied(
    (
      await request.post(
        `${API}/projects/${projectId}/analytics/learnings/${learning.id as string}/approve`,
        { headers: outsider, data: {} },
      )
    ).status(),
    "approve learning",
  );
  denied(
    (
      await request.post(`${API}/projects/${projectId}/analytics/comments`, {
        headers: outsider,
        data: { targetType: "ANALYSIS", targetId: saved.id as string, body: "intrusion" },
      })
    ).status(),
    "post comment",
  );
  denied(
    (
      await request.post(`${API}/projects/${projectId}/analytics/bookmarks`, {
        headers: outsider,
        data: { targetType: "METRIC", targetId: metricId },
      })
    ).status(),
    "create bookmark",
  );
  denied(
    (
      await request.get(`${API}/projects/${projectId}/analytics/timeline`, { headers: outsider })
    ).status(),
    "outcome timeline",
  );
  denied(
    (
      await request.post(`${API}/projects/${projectId}/analytics/notebook`, {
        headers: outsider,
        data: { question: "snoop?", metricId },
      })
    ).status(),
    "notebook entry",
  );
  denied(
    (
      await request.get(`${API}/projects/${projectId}/metrics/${metricId}/inspector`, {
        headers: outsider,
      })
    ).status(),
    "metric inspector",
  );
});

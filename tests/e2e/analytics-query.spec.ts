import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.9: query engine — typed ad-hoc queries segment and
 * filter deterministically, unsafe specs are rejected (strict
 * allowlist, no SQL surface), saved QUERY analyses re-run,
 * non-QUERY kinds refuse execution, outsiders are denied, and
 * the query panel drives the same flows.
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

async function signupViaApi(name: string, email: string): Promise<Hdrs> {
  const ctx = await pwRequest.newContext();
  try {
    const res = await ctx.post(`${API}/auth/sign-up/email`, {
      data: { name, email, password: "TestPass123!" },
    });
    expect([200, 201], `signup ${email}`).toContain(res.status());
    const setCookie = res.headers()["set-cookie"] ?? "";
    const Cookie = setCookie
      .split(/,(?=\s*[^;]+?=)/)
      .map((c) => c.split(";")[0]!.trim())
      .filter(Boolean)
      .join("; ");
    expect(Cookie).toBeTruthy();
    return { Cookie };
  } finally {
    await ctx.dispose();
  }
}

async function readJson(res: {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
}): Promise<Json> {
  const body = (await res.json()) as Json;
  expect(res.ok(), JSON.stringify(body)).toBeTruthy();
  return body;
}

test("query engine: segmentation, filters, spec rejection, saved run, authz, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-query-${stamp}@example.com`;
  const wsName = `Analytics Query WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Query User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Query Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Query Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const outsider = await signupViaApi("Query Outsider", `analytics-query-out-${stamp}@example.com`);

  const metric = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics`, {
      headers: owner,
      data: {
        key: "signups",
        name: "Signups",
        definition: "New signups per day by plan.",
        aggregation: "SUM",
        timeGrain: "DAY",
      },
    }),
  );
  const metricId = metric.id as string;

  const record = async (periodStart: string, value: number, plan: string) =>
    readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
        headers: owner,
        data: { periodStart, value, dimensions: { plan } },
      }),
    );
  await record("2026-01-01T00:00:00.000Z", 10, "pro");
  await record("2026-01-02T00:00:00.000Z", 20, "pro");
  await record("2026-01-01T00:00:00.000Z", 5, "free");

  // Segmented ad-hoc query.
  const segmented = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/query`, {
      headers: owner,
      data: { metricId, segmentBy: "plan" },
    }),
  );
  const segments = segmented.segments as Array<{
    segment: string | null;
    points: Array<{ value: number | null }>;
  }>;
  expect(segments.map((s) => s.segment).sort()).toEqual(["free", "pro"]);
  const pro = segments.find((s) => s.segment === "pro")!;
  expect(pro.points.map((p) => p.value)).toEqual([10, 20]);

  // Filtered query.
  const filtered = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/query`, {
      headers: owner,
      data: { metricId, filters: [{ dimension: "plan", values: ["pro"] }] },
    }),
  );
  const filteredSegs = filtered.segments as typeof segments;
  expect(filteredSegs).toHaveLength(1);
  expect(filteredSegs[0]!.points.map((p) => p.value)).toEqual([10, 20]);

  // Unsafe specs rejected.
  const badSegment = await request.post(`${API}/projects/${projectId}/metrics/query`, {
    headers: owner,
    data: { metricId, segmentBy: "Bad Name!" },
  });
  expect(badSegment.status(), "bad segmentBy rejected").toBe(400);
  const badKey = await request.post(`${API}/projects/${projectId}/metrics/query`, {
    headers: owner,
    data: { metricId, rawSql: "SELECT 1" },
  });
  expect(badKey.status(), "unknown spec key rejected").toBe(400);

  // Saved QUERY analysis + run.
  const saved = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/analyses`, {
      headers: owner,
      data: {
        title: "Signups by plan",
        kind: "QUERY",
        spec: { metricId, segmentBy: "plan" },
      },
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
  expect((run.segments as unknown[]).length).toBe(2);

  // Kinds beyond the current slice are not executable yet (FUNNEL
  // became executable in 3.14.11; ENGAGEMENT in 3.14.13; COMPARISON
  // in 3.14.14; EXPERIMENT analyses land via runAnalysis in 3.14.16).
  const funnel = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/analyses`, {
      headers: owner,
      data: { title: "Future experiment", kind: "EXPERIMENT", spec: {} },
    }),
  );
  const funnelRun = await request.post(
    `${API}/projects/${projectId}/analytics/analyses/${funnel.id as string}/run`,
    { headers: owner, data: {} },
  );
  expect(funnelRun.status(), "EXPERIMENT not executable yet").toBe(409);

  // Outsider denied.
  const denied = await request.post(`${API}/projects/${projectId}/metrics/query`, {
    headers: outsider,
    data: { metricId, segmentBy: "plan" },
  });
  expect(denied.ok(), "outsider query denied").toBeFalsy();

  // UI: segment by plan, run, save, re-run from the saved list.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Query engine")).toBeVisible({ timeout: 20_000 });
  await fillSettled(page.getByLabel("Segment by", { exact: true }), "plan");
  await page.getByRole("button", { name: "Run query", exact: true }).click({ timeout: 20_000 });
  await expect(page.getByLabel("Query result")).toContainText("pro", { timeout: 20_000 });
  await expect(page.getByLabel("Query result")).toContainText("free");

  await fillSettled(page.getByLabel("Analysis title"), "UI saved");
  await page.getByRole("button", { name: "Save analysis", exact: true }).click({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: /Run: UI saved/ })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: /Run: UI saved/ }).click({ timeout: 20_000 });
  await expect(page.getByLabel("Query result")).toContainText("Segments:", { timeout: 20_000 });
});

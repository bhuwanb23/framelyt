import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.14: segmentation & comparison — dimension
 * groups match verified values, the privacy floor suppresses
 * small groups server-side, subject overlap warns, saved
 * segments restrict comparisons, saved COMPARISON analyses
 * run, and the panel renders.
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

test("segmentation: groups, suppression, overlap, saved segment + COMPARISON run, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-segmentation-${stamp}@example.com`;
  const wsName = `Analytics Segmentation WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Segmentation User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Segmentation Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Segmentation Project").first()).toBeVisible({ timeout: 15_000 });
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
        key: "revenue_events",
        name: "Revenue Events",
        definition: "Revenue events by plan and subject.",
        aggregation: "SUM",
      },
    }),
  );
  const metricId = metric.id as string;

  type Row = [string, number, string, string]; // periodStart, value, plan, subject
  const rows: Row[] = [
    ["2026-01-05T00:00:00.000Z", 10, "free", "u1"],
    ["2026-01-06T00:00:00.000Z", 20, "free", "u2"],
    ["2026-01-07T00:00:00.000Z", 5, "pro", "u3"],
    ["2026-01-08T00:00:00.000Z", 1, "free", "u4"],
    ["2026-01-09T00:00:00.000Z", 2, "pro", "u4"],
  ];
  for (const [periodStart, value, plan, subject] of rows) {
    await readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
        headers: owner,
        data: { periodStart, value, dimensions: { plan, subject } },
      }),
    );
  }

  type Group = {
    segment: string;
    subjectCount: number;
    value: number | null;
    suppressed: boolean;
  };
  const compare = async (data: Json): Promise<Json> =>
    readJson(
      await request.post(`${API}/projects/${projectId}/metrics/${metricId}/segments/compare`, {
        headers: owner,
        data,
      }),
    );

  const base = await compare({ segmentBy: "plan", minGroupSize: 2 });
  const groups = base.groups as Group[];
  expect(groups.find((g) => g.segment === "free")!.value).toBe(31);
  expect(groups.find((g) => g.segment === "free")!.subjectCount).toBe(3);
  expect(groups.find((g) => g.segment === "pro")!.value).toBe(7);
  expect(base.overlapSubjects).toBe(1);
  expect((base.warnings as string[]).some((w) => w.includes("more than one group"))).toBeTruthy();

  // Privacy floor: min 3 suppresses the 2-subject pro group.
  const suppressed = await compare({ segmentBy: "plan", minGroupSize: 3 });
  const pro = (suppressed.groups as Group[]).find((g) => g.segment === "pro")!;
  expect(pro.suppressed).toBe(true);
  expect(pro.value).toBeNull();

  // Saved segment restricts the comparison; duplicate key conflicts.
  const segment = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/segments`, {
      headers: owner,
      data: {
        key: "free_plan",
        name: "Free Plan",
        definition: { filters: [{ dimension: "plan", values: ["free"] }] },
      },
    }),
  );
  const dup = await request.post(`${API}/projects/${projectId}/analytics/segments`, {
    headers: owner,
    data: {
      key: "free_plan",
      name: "Free Plan Again",
      definition: { filters: [] },
    },
  });
  expect(dup.status(), "duplicate segment key conflicts").toBe(409);

  const restricted = await compare({
    segmentBy: "plan",
    minGroupSize: 1,
    segmentId: segment.id as string,
  });
  expect((restricted.groups as Group[]).map((g) => g.segment)).toEqual(["free"]);

  // Saved COMPARISON analysis runs through the analyses endpoint.
  const saved = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/analyses`, {
      headers: owner,
      data: {
        title: "Plan comparison",
        kind: "COMPARISON",
        spec: { metricId, segmentBy: "plan", minGroupSize: 2 },
      },
    }),
  );
  const run = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/analyses/${saved.id as string}/run`,
      { headers: owner, data: {} },
    ),
  );
  expect((run.groups as Group[]).find((g) => g.segment === "free")!.value).toBe(31);

  // UI panel.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Segmentation")).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("button", { name: "Run comparison", exact: true })
    .click({ timeout: 20_000 });
  const segResult = page.getByLabel("Segmentation result");
  await expect(segResult).toContainText("free", { timeout: 20_000 });
  await expect(segResult).toContainText("31");
  await expect(segResult).toContainText("more than one group");
});

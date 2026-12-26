import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.5: data import foundation — CSV import accepts valid
 * rows, rejects malformed/duplicate rows with actionable reasons,
 * stores provenance (content hash + schema version), dry runs
 * store nothing, and the import panel drives the same flow in UI.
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

test("import: CSV validation, provenance, dry run, and UI panel", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-import-${stamp}@example.com`;
  const wsName = `Analytics Import WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Import User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Import Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Import Project").first()).toBeVisible({ timeout: 15_000 });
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
        key: "signups",
        name: "Signups",
        definition: "New workspace signups per period.",
        aggregation: "COUNT",
      },
    }),
  );
  const metricId = metric.id as string;

  const csv = [
    "period_start,value,dim_plan",
    "2026-01-01T00:00:00.000Z,10,pro",
    "2026-01-02T00:00:00.000Z,20,pro",
    "bad-date,30,pro",
    "2026-01-03T00:00:00.000Z,abc,free",
    "2026-01-01T00:00:00.000Z,99,pro",
  ].join("\n");

  const result = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/import`, {
      headers: owner,
      data: { format: "CSV", content: csv },
    }),
  );
  expect(result.acceptedCount).toBe(2);
  expect(result.rejectedCount).toBe(3);
  expect(result.rowCount).toBe(5);
  expect((result.contentHash as string).length).toBe(64);
  const rejections = result.rejections as Array<{ row: number; reason: string }>;
  expect(rejections.map((r) => r.row)).toEqual([4, 5, 6]);
  expect(rejections[2]!.reason).toContain("Duplicate");

  const meas1 = await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
      headers: owner,
    }),
  );
  const measList = meas1 as unknown as Array<Json>;
  expect(measList).toHaveLength(2);
  expect(measList.every((m) => m.source === "IMPORT")).toBe(true);

  // Dry run reports would-be accepted rows but stores nothing.
  const dry = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/import`, {
      headers: owner,
      data: {
        format: "JSON",
        content: JSON.stringify([{ period_start: "2026-02-01T00:00:00.000Z", value: 5 }]),
        dryRun: true,
      },
    }),
  );
  expect(dry.dryRun).toBe(true);
  expect(dry.acceptedCount).toBe(1);

  // Provenance: latest import record carries hash + schema version.
  const imports = (await readJson(
    await request.get(`${API}/projects/${projectId}/analytics/imports?metricId=${metricId}`, {
      headers: owner,
    }),
  )) as unknown as Array<Json>;
  expect(imports.length).toBeGreaterThanOrEqual(2);
  expect((imports[0]!.contentHash as string).length).toBe(64);
  expect(imports[0]!.schemaVersion).toBe(1);

  // UI: import one more CSV row through the panel.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Data import")).toBeVisible({ timeout: 20_000 });
  await fillSettled(
    page.getByLabel("Import content"),
    "period_start,value\n2026-03-01T00:00:00.000Z,77",
  );
  await page
    .getByRole("button", { name: "Import measurements", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Import result")).toContainText("Accepted: 1", { timeout: 20_000 });

  const meas2 = (await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${metricId}/measurements`, {
      headers: owner,
    }),
  )) as unknown as Array<Json>;
  expect(meas2).toHaveLength(3);
});

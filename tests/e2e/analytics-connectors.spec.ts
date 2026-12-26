import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.6: connector framework — a PostHog data source with
 * an env-var credential reference validates as UNCONFIGURED when
 * the env var is absent (the E2E run clears POSTHOG_API_KEY),
 * sync/datasets refuse with 409, non-connector kinds report
 * UNCONFIGURED, and the connector panel surfaces the same state.
 * No real credentials or network are involved.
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

test("connectors: env-off PostHog source is UNCONFIGURED, sync refused, panel shows status", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-conn-${stamp}@example.com`;
  const wsName = `Analytics Conn WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Connector User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Connector Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Connector Project").first()).toBeVisible({ timeout: 15_000 });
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
  const source = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/data-sources`, {
      headers: owner,
      data: {
        kind: "POSTHOG",
        name: "PostHog prod",
        config: {
          host: "https://us.posthog.com",
          projectRef: "999",
          credentialEnvRef: "POSTHOG_API_KEY",
        },
      },
    }),
  );
  const sourceId = source.id as string;

  // Validate: env var absent in the E2E environment → UNCONFIGURED.
  const validation = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/data-sources/${sourceId}/validate`, {
      headers: owner,
      data: {},
    }),
  );
  expect(validation.status).toBe("UNCONFIGURED");
  expect(validation.message as string).toContain("POSTHOG_API_KEY");

  // Sync and discovery refuse while unconfigured.
  const syncRes = await request.post(
    `${API}/projects/${projectId}/metrics/${metric.id as string}/sync`,
    {
      headers: owner,
      data: {
        dataSourceId: sourceId,
        from: "2026-01-01T00:00:00.000Z",
        to: "2026-02-01T00:00:00.000Z",
      },
    },
  );
  expect(syncRes.status(), "sync while UNCONFIGURED refused").toBe(409);

  const datasetsRes = await request.get(
    `${API}/projects/${projectId}/analytics/data-sources/${sourceId}/datasets`,
    { headers: owner },
  );
  expect(datasetsRes.status(), "datasets while UNCONFIGURED refused").toBe(409);

  // Non-connector kinds validate as UNCONFIGURED with guidance.
  const manual = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/data-sources`, {
      headers: owner,
      data: { kind: "MANUAL", name: "Manual entry" },
    }),
  );
  const manualValidation = await readJson(
    await request.post(
      `${API}/projects/${projectId}/analytics/data-sources/${manual.id as string}/validate`,
      { headers: owner, data: {} },
    ),
  );
  expect(manualValidation.status).toBe("UNCONFIGURED");
  expect(manualValidation.message as string).toContain("not live connectors");

  // UI: connector panel validates and shows UNCONFIGURED.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Connectors")).toBeVisible({ timeout: 20_000 });
  const select = page.getByLabel("Connector data source");
  await expect
    .poll(async () => select.locator("option").count(), { timeout: 20_000 })
    .toBeGreaterThan(0);
  await select.selectOption({ label: "PostHog prod (POSTHOG)" });
  await page.getByRole("button", { name: "Validate connection", exact: true }).click({
    timeout: 20_000,
  });
  await expect(page.getByLabel("Connectors")).toContainText("UNCONFIGURED", { timeout: 20_000 });
});

import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.3: Analytics Studio UI shell — IDE Analytics section
 * renders explorer/workbench/assistant/activity regions; create a
 * metric and record a manual measurement from the UI; API verifies
 * persistence; an outsider is denied.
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

test("analytics studio: regions, create metric, record measurement, outsider denied", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-ui-${stamp}@example.com`;
  const wsName = `Analytics WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Analytics User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Analytics Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Analytics Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const outsider = await signupViaApi("Analytics Outsider", `analytics-out-${stamp}@example.com`);

  // Open the Analytics section from feature navigation.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });

  await expect(page.getByLabel("Analytics explorer")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Analytics workbench")).toBeVisible();
  await expect(page.getByLabel("AI analytics assistant")).toBeVisible();
  await expect(page.getByLabel("Data activity")).toBeVisible();

  // Create a metric through the workbench form.
  await fillSettled(page.getByLabel("Metric key", { exact: true }), "activation_rate");
  await fillSettled(page.getByLabel("Metric name", { exact: true }), "Activation Rate");
  await fillSettled(
    page.getByLabel("Metric definition", { exact: true }),
    "Share of new workspaces completing onboarding in the period.",
  );
  await page.getByRole("button", { name: "Create metric", exact: true }).click({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: /Activation Rate/ }).first()).toBeVisible({
    timeout: 20_000,
  });

  // Record a manual measurement.
  await fillSettled(page.getByLabel("Period start"), "2026-01-05T00:00");
  await fillSettled(page.getByLabel("Measurement value"), "42");
  await page
    .getByRole("button", { name: "Record measurement", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByRole("cell", { name: "42" })).toBeVisible({ timeout: 20_000 });

  // API verification: exactly one metric with the created key, one measurement.
  const listRes = await request.get(`${API}/projects/${projectId}/metrics`, { headers: owner });
  expect(listRes.ok()).toBeTruthy();
  const metrics = (await listRes.json()) as Array<{ id: string; key?: string }>;
  const metric = metrics.find((m) => m.key === "activation_rate");
  expect(metric, "metric list contains activation_rate").toBeTruthy();

  const measRes = await request.get(
    `${API}/projects/${projectId}/metrics/${metric!.id}/measurements`,
    { headers: owner },
  );
  expect(measRes.ok()).toBeTruthy();
  const measurements = (await measRes.json()) as Array<{ value: number; source: string }>;
  expect(measurements).toHaveLength(1);
  expect(measurements[0]!.value).toBe(42);
  expect(measurements[0]!.source).toBe("MANUAL");

  // Outsider cannot read project metrics.
  const denied = await request.get(`${API}/projects/${projectId}/metrics`, { headers: outsider });
  expect(denied.ok(), "outsider metrics read must fail").toBeFalsy();
});

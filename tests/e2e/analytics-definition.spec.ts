import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.4: metric definition engine — dependency validation
 * (unknown ids, self-reference, cycles rejected server-side),
 * definition-report endpoint, definition-bearing edits appending
 * a new definition version, and the builder panel save flow.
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

test("definition engine: deps validated, cycle rejected, panel save versions", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-def-${stamp}@example.com`;
  const wsName = `Analytics Def WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Definition User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Definition Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Definition Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  // Metric B (base), then metric A depending on B.
  const b = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics`, {
      headers: owner,
      data: {
        key: "eligible_users",
        name: "Eligible Users",
        definition: "Eligible new accounts created in the period.",
        aggregation: "COUNT",
      },
    }),
  );
  const a = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics`, {
      headers: owner,
      data: {
        key: "activation_rate",
        name: "Activation Rate",
        definition: "Activated eligible accounts divided by eligible accounts.",
        aggregation: "RATIO",
        numeratorDefinition: "Eligible accounts completing activation.",
        dependsOnMetricIds: [b.id as string],
      },
    }),
  );

  // Unknown dependency is rejected.
  const unknownDep = await request.post(`${API}/projects/${projectId}/metrics`, {
    headers: owner,
    data: {
      key: "broken_metric",
      name: "Broken",
      definition: "Depends on a metric that does not exist.",
      dependsOnMetricIds: ["no-such-metric"],
    },
  });
  expect(unknownDep.status(), "unknown dependency rejected").toBe(400);

  // Cycle B -> A -> B is rejected with the current version known.
  const bNow = await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${b.id as string}`, { headers: owner }),
  );
  const cycleRes = await request.patch(`${API}/projects/${projectId}/metrics/${b.id as string}`, {
    headers: owner,
    data: { expectedVersion: bNow.version, dependsOnMetricIds: [a.id as string] },
  });
  expect(cycleRes.status(), "dependency cycle rejected").toBe(400);
  const cycleBody = (await cycleRes.json()) as Json;
  expect(JSON.stringify(cycleBody)).toContain("cycle");

  // Self-dependency is rejected.
  const aNow = await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${a.id as string}`, { headers: owner }),
  );
  const selfRes = await request.patch(`${API}/projects/${projectId}/metrics/${a.id as string}`, {
    headers: owner,
    data: { expectedVersion: aNow.version, dependsOnMetricIds: [a.id as string] },
  });
  expect(selfRes.status(), "self dependency rejected").toBe(400);

  // Definition report endpoint.
  const report = await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${a.id as string}/definition-report`, {
      headers: owner,
    }),
  );
  expect(typeof report.score).toBe("number");
  expect(report.unknownDependencyIds).toEqual([]);
  expect(report.dependencyCycle).toBeNull();

  // UI: open Analytics, select Activation Rate (newest selection is by
  // creation order fallback — click explicitly), set numerator, save.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Analytics workbench")).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("button", { name: /Activation Rate/ })
    .first()
    .click({ timeout: 20_000 });
  await fillSettled(
    page.getByLabel("Denominator definition", { exact: true }),
    "Eligible accounts created in the period.",
  );
  await page
    .getByRole("button", { name: "Save definition", exact: true })
    .click({ timeout: 20_000 });

  // A definition-bearing save appended version 2 server-side.
  await expect
    .poll(
      async () => {
        const versionsRes = await request.get(
          `${API}/projects/${projectId}/metrics/${a.id as string}/versions`,
          { headers: owner },
        );
        const versions = (await versionsRes.json()) as unknown[];
        return versions.length;
      },
      { timeout: 20_000 },
    )
    .toBe(2);

  const aAfter = await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${a.id as string}`, { headers: owner }),
  );
  expect(aAfter.definitionVersion).toBe(2);
  expect(aAfter.denominatorDefinition).toContain("Eligible accounts created");
});

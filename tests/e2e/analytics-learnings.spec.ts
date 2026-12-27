import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.19: product learning engine — structured
 * learnings draft → approve → archive with optimistic
 * transitions, linked evidence/decision/outcome validation,
 * due-review listing, and the learnings panel.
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

test("learnings: draft→approve→archive, due list, link validation, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-learnings-${stamp}@example.com`;
  const wsName = `Analytics Learnings WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Learnings User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Learnings Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Learnings Project").first()).toBeVisible({ timeout: 15_000 });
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

  const decisionRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Simplify onboarding",
      question: "Should onboarding be simplified?",
      choice: "Yes — ship the simplified flow",
    },
  });
  expect(decisionRes.status(), "decision created").toBe(201);
  const decision = (await decisionRes.json()) as { id: string };

  const learning = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/learnings`, {
      headers: owner,
      data: {
        title: "Activation up, retention flat",
        conclusion: "Onboarding completion improved; seven-day retention unchanged.",
        hypothesis: "Simplification lifts activation.",
        observedResult: "Activation +50% (20→30); retention cohort flat.",
        interpretation: "Investigate whether onboarding gains convert to sustained value.",
        confidence: "MEDIUM",
        decisionEntityId: decision.id,
        metricEntityId: metricId,
        evidenceEntityIds: [decision.id],
        reviewDueAt: "2026-01-01T00:00:00.000Z",
      },
    }),
  );
  const learningId = learning.id as string;
  expect(learning.status).toBe("DRAFT");
  expect(learning.confidence).toBe("MEDIUM");

  // Unknown evidence rejected.
  const bad = await request.post(`${API}/projects/${projectId}/analytics/learnings`, {
    headers: owner,
    data: {
      title: "Bad evidence",
      conclusion: "x",
      evidenceEntityIds: ["missing-evidence"],
    },
  });
  expect(bad.status(), "unknown evidence rejected").toBe(400);

  // Due list includes the past-due DRAFT.
  const dueRes = await readJson(
    await request.get(`${API}/projects/${projectId}/analytics/learnings/due`, {
      headers: owner,
    }),
  );
  const due = dueRes as unknown as Array<{ id: string }>;
  expect(due.some((l) => l.id === learningId)).toBeTruthy();

  // Approve → ACTIVE; second approve conflicts; archive → ARCHIVED.
  const approved = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/learnings/${learningId}/approve`, {
      headers: owner,
      data: {},
    }),
  );
  expect(approved.status).toBe("ACTIVE");
  const again = await request.post(
    `${API}/projects/${projectId}/analytics/learnings/${learningId}/approve`,
    { headers: owner, data: {} },
  );
  expect(again.status(), "double approve conflicts").toBe(409);
  const archived = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/learnings/${learningId}/archive`, {
      headers: owner,
      data: {},
    }),
  );
  expect(archived.status).toBe("ARCHIVED");

  // UI panel: draft a learning, approve it from the list.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Product learnings")).toBeVisible({ timeout: 20_000 });
  await fillSettled(page.getByLabel("Learning title"), "UI drafted learning");
  await page
    .getByRole("button", { name: "Draft learning", exact: true })
    .click({ timeout: 20_000 });
  const list = page.getByLabel("Learning list");
  await expect(list).toContainText("UI drafted learning", { timeout: 20_000 });
  await list.getByRole("button", { name: "Approve", exact: true }).first().click();
  await expect(list).toContainText("UI drafted learning — ACTIVE", { timeout: 20_000 });
});

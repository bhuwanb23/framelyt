import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.14.22: collaboration & advanced UX — metric
 * ownership, comments + review requests on analyses,
 * bookmarks, Analysis Notebook, Metric Inspector, Explain
 * This Chart, and the Product Outcome Timeline.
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

test("collab: ownership, comments, review, bookmark, notebook, inspector, explain, timeline", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `analytics-collab-${stamp}@example.com`;
  const wsName = `Analytics Collab WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Collab User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Collab Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Collab Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const session = await readJson(await request.get(`${API}/auth/get-session`, { headers: owner }));
  const meId = (session.user as Json).id as string;
  expect(meId).toBeTruthy();

  const metric = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics`, {
      headers: owner,
      data: {
        key: "activation_events",
        name: "Activation Events",
        definition: "Daily activation events.",
        aggregation: "SUM",
        ownerId: "owner-user-1",
      },
    }),
  );
  const metricId = metric.id as string;
  expect(metric.ownerId).toBe("owner-user-1");
  expect(metric.definitionVersion).toBe(1);

  // Ownership change: version bumps, definitionVersion does not.
  const patched = await readJson(
    await request.patch(`${API}/projects/${projectId}/metrics/${metricId}`, {
      headers: owner,
      data: { expectedVersion: metric.version as number, ownerId: meId },
    }),
  );
  expect(patched.ownerId).toBe(meId);
  expect(patched.definitionVersion).toBe(1);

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

  const decisionRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Simplify onboarding",
      question: "Should onboarding be simplified?",
      choice: "Yes — ship the simplified flow",
    },
  });
  expect(decisionRes.status(), "decision created").toBe(201);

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
  const analysisId = saved.id as string;

  // Comment on the analysis.
  const comment = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/comments`, {
      headers: owner,
      data: {
        targetType: "ANALYSIS",
        targetId: analysisId,
        body: "Activation jumped after Jan 5 — worth a closer look.",
      },
    }),
  );
  expect(comment.id).toBeTruthy();
  const comments = (await readJson(
    await request.get(
      `${API}/projects/${projectId}/analytics/comments?targetType=ANALYSIS&targetId=${analysisId}`,
      { headers: owner },
    ),
  )) as unknown as Json[];
  expect(comments.some((c) => String(c.body).includes("closer look"))).toBeTruthy();

  // Review request with self as reviewer (workspace member).
  const review = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/review-requests`, {
      headers: owner,
      data: {
        targetType: "ANALYSIS",
        targetId: analysisId,
        title: "Activation analysis review",
        reviewerIds: [meId],
      },
    }),
  );
  expect(review.id).toBeTruthy();
  expect(review.targetType).toBe("ANALYSIS");

  // Bookmark lifecycle.
  const bookmark = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/bookmarks`, {
      headers: owner,
      data: { targetType: "METRIC", targetId: metricId },
    }),
  );
  expect(bookmark.id).toBeTruthy();
  const again = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/bookmarks`, {
      headers: owner,
      data: { targetType: "METRIC", targetId: metricId },
    }),
  );
  expect(again.id).toBe(bookmark.id);
  await readJson(
    await request.delete(
      `${API}/projects/${projectId}/analytics/bookmarks?targetType=METRIC&targetId=${metricId}`,
      { headers: owner },
    ),
  );
  const afterDelete = (await readJson(
    await request.get(`${API}/projects/${projectId}/analytics/bookmarks`, { headers: owner }),
  )) as unknown as Json[];
  expect(afterDelete.some((b) => b.targetId === metricId)).toBe(false);

  // Notebook entry records question → result → interpretation.
  const entry = await readJson(
    await request.post(`${API}/projects/${projectId}/analytics/notebook`, {
      headers: owner,
      data: {
        question: "What is the latest activation?",
        metricId,
        interpretation: "Latest point is from Jan 6.",
      },
    }),
  );
  expect(String(entry.resultSummary)).toContain("30");

  // Metric Inspector + Explain This Chart.
  const inspector = await readJson(
    await request.get(`${API}/projects/${projectId}/metrics/${metricId}/inspector`, {
      headers: owner,
    }),
  );
  expect((inspector.metric as Json).id).toBe(metricId);
  expect((inspector.versions as unknown[]).length).toBeGreaterThanOrEqual(1);
  expect(inspector.calculation).toBeTruthy();

  const explained = await readJson(
    await request.post(`${API}/projects/${projectId}/metrics/${metricId}/explain`, {
      headers: owner,
      data: {},
    }),
  );
  expect(String(explained.explanation)).toContain("30");
  expect((explained.evidence as unknown[]).length).toBeGreaterThanOrEqual(1);
  expect((explained.limitations as string[]).join(" ")).toContain("causation");

  // Timeline merges decision + metric observation.
  const timeline = (await readJson(
    await request.get(`${API}/projects/${projectId}/analytics/timeline`, { headers: owner }),
  )) as unknown as Json[];
  const kinds = timeline.map((t) => t.kind as string);
  expect(kinds).toContain("DECISION");
  expect(kinds).toContain("METRIC_OBSERVATION");

  // UI: post a comment from the collab panel; inspect; load timeline.
  await page
    .getByLabel("Feature navigation")
    .getByRole("button", { name: "Analytics", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Analytics collaboration")).toBeVisible({ timeout: 20_000 });
  await fillSettled(page.getByLabel("Collab target ID"), analysisId);
  await fillSettled(page.getByLabel("Collab comment body"), "UI comment from collab spec.");
  await page.getByRole("button", { name: "Post comment", exact: true }).click({ timeout: 20_000 });
  await expect(page.getByLabel("Collab comment list")).toContainText(
    "UI comment from collab spec.",
    {
      timeout: 20_000,
    },
  );

  await expect(page.getByLabel("Metric inspector")).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("button", { name: "Inspect metric", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Inspector details")).toContainText("Activation Events", {
    timeout: 20_000,
  });

  await page.getByRole("button", { name: "Load timeline", exact: true }).click({ timeout: 20_000 });
  await expect(page.getByLabel("Timeline event list")).toContainText("DECISION", {
    timeout: 20_000,
  });
});

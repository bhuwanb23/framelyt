import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave E (3.8.15–3.8.17) — governance: review/approval with the
 * criteria gate, immutable baselines (+ compare drift), version history
 * diff + copy-forward restore, and read-only Living-Requirements impact
 * preview (fake provider; no AI surface in this wave).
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

async function fillTyped(locator: ReturnType<Page["getByLabel"]>, value: string): Promise<void> {
  await locator.click({ timeout: 20_000 });
  await locator.press("Control+A");
  await locator.pressSequentially(value, { timeout: 20_000 });
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
}

const API = "http://localhost:4000/api/v1";

test("requirements governance: review, baseline, history, impact", async ({ page, request }) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `req-g-${stamp}@example.com`;
  const wsName = `ReqG WS ${stamp}`;
  const titleA = "Patient books an appointment";
  const descA = "The system shall let a patient book an appointment quickly.";
  const titleB = "Clinic sends confirmation";

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Req G User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Governance Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Governance Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Requirements", exact: true })
    .click({ timeout: 20_000 });
  const workspace = page.getByLabel(/requirements workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/requirements navigator/i);
  const workbench = workspace.getByLabel(/requirements workbench/i);
  const list = navigator.getByLabel(/requirement list/i);

  async function createViaNavigator(
    title: string,
    description: string,
    expectedKey: string,
  ): Promise<void> {
    await fillTyped(navigator.getByLabel(/requirement title/i), title);
    await fillTyped(navigator.getByLabel(/requirement description/i), description);
    const posted = page.waitForResponse(
      (r) => r.request().method() === "POST" && /\/requirements$/.test(r.url()),
      { timeout: 30_000 },
    );
    await navigator.getByRole("button", { name: /create requirement/i }).click({ timeout: 20_000 });
    const res = await posted;
    expect(res.status()).toBe(201);
    const created = (await res.json()) as { key: string };
    expect(created.key).toBe(expectedKey);
    await expect(list).toContainText(title, { timeout: 15_000 });
    await navigator.getByLabel(/search requirements/i).fill("");
    await expect(list).toContainText("REQ-001", { timeout: 15_000 });
  }

  await createViaNavigator(titleA, descA, "REQ-001");
  await createViaNavigator(titleB, "The system shall email a confirmation.", "REQ-002");

  const listRes = await request.get(`${API}/projects/${projectId}/requirements`, { headers });
  const rows = (await listRes.json()) as Array<{ id: string; key: string }>;
  const reqAId = rows.find((r) => r.key === "REQ-001")!.id;
  const reqBId = rows.find((r) => r.key === "REQ-002")!.id;

  // Select REQ-001 in the navigator (row button name carries key + meta).
  await list
    .getByRole("button", { name: /^REQ-001 Patient books an appointment DRAFT/ })
    .click({ timeout: 20_000 });

  const editor = workbench.getByLabel(/requirement detail/i);
  await expect(editor).toContainText("REQ-001", { timeout: 15_000 });
  const lifecycleSelect = editor.getByLabel("Lifecycle", { exact: true });
  await expect(lifecycleSelect).toHaveValue("DRAFT", { timeout: 15_000 });

  // Dependency A -> B via the dependencies panel.
  const depsPanel = workbench.getByLabel(/requirement dependencies/i);
  await depsPanel
    .getByLabel("Depends on requirement", { exact: true })
    .selectOption({ label: `REQ-002 ${titleB}` }, { timeout: 20_000 });
  await depsPanel
    .getByLabel("Dependency type", { exact: true })
    .selectOption("DEPENDS_ON", { timeout: 20_000 });
  await depsPanel.getByRole("button", { name: "Add dependency" }).click({ timeout: 20_000 });
  await expect(depsPanel).toContainText("REQ-002", { timeout: 15_000 });

  // Evidence on A via the traceability panel.
  const tracePanel = workbench.getByLabel(/traceability matrix/i);
  await fillTyped(tracePanel.getByLabel(/evidence source location/i), "Interview #12");
  await fillTyped(tracePanel.getByLabel(/evidence excerpt/i), "Patients abandon slow booking");
  await tracePanel
    .getByLabel(/evidence verification/i)
    .selectOption("SUPPORTED", { timeout: 20_000 });
  await tracePanel.getByRole("button", { name: "Attach evidence" }).click({ timeout: 20_000 });
  await expect(tracePanel).toContainText("Interview #12", { timeout: 15_000 });

  // Review: submit for review from the review panel.
  const reviewPanel = workbench.getByLabel("Requirement review", { exact: true });
  await fillTyped(reviewPanel.getByLabel(/review rationale/i), "Ready for approval");
  await reviewPanel.getByRole("button", { name: "Submit for review" }).click({ timeout: 20_000 });
  // Settle on real server truth (header version), not select-option text.
  await expect(editor).toContainText("SUBMITTED · version 2", { timeout: 15_000 });
  await expect(lifecycleSelect).toHaveValue("SUBMITTED", { timeout: 15_000 });

  // Move to IN_REVIEW via the editor lifecycle select + save.
  await lifecycleSelect.selectOption("IN_REVIEW", { timeout: 20_000 });
  await editor.getByRole("button", { name: "Save requirement" }).click({ timeout: 20_000 });
  await expect(editor).toContainText("IN_REVIEW · version 3", { timeout: 15_000 });
  await expect(lifecycleSelect).toHaveValue("IN_REVIEW", { timeout: 15_000 });

  // Approve without criteria -> gate alert surfaces in the review panel.
  await expect(reviewPanel).toContainText("Approval is gated", { timeout: 15_000 });
  await reviewPanel
    .getByRole("button", { name: "Approve", exact: true })
    .click({ timeout: 20_000 });
  await expect(reviewPanel.getByRole("alert")).toBeVisible({ timeout: 15_000 });
  await expect(editor).toContainText("IN_REVIEW · version 3", { timeout: 15_000 });

  // Add a criterion in the editor; the gate note clears.
  await fillTyped(
    editor.getByLabel(/criterion text/i),
    "Given a patient, when they book, then it persists.",
  );
  await editor.getByRole("button", { name: "Add criterion" }).click({ timeout: 20_000 });
  await expect(editor).toContainText("Given a patient, when they book, then it persists.", {
    timeout: 15_000,
  });
  await expect(reviewPanel).not.toContainText("Approval is gated", { timeout: 15_000 });

  await reviewPanel
    .getByRole("button", { name: "Approve", exact: true })
    .click({ timeout: 20_000 });
  await expect(editor).toContainText(/APPROVED · version \d+/, { timeout: 15_000 });
  await expect(reviewPanel.getByLabel(/review history/i)).toContainText("APPROVED", {
    timeout: 15_000,
  });

  // Baseline: freeze the approved set, then edit A and compare drift.
  const baselinePanel = workbench.getByLabel(/requirement baselines/i);
  await fillTyped(baselinePanel.getByLabel("Baseline name", { exact: true }), "MVP baseline");
  await fillTyped(baselinePanel.getByLabel("Version label", { exact: true }), "v1.0");
  await baselinePanel.getByRole("button", { name: "Create baseline" }).click({ timeout: 20_000 });
  const baselineBtn = baselinePanel.getByRole("button", {
    name: "Baseline MVP baseline v1.0",
  });
  await expect(baselineBtn).toBeVisible({ timeout: 20_000 });
  await baselineBtn.click({ timeout: 20_000 });
  await expect(baselinePanel.getByLabel(/baseline detail/i)).toContainText("REQ-001", {
    timeout: 15_000,
  });

  const newDesc = "The system shall let a patient book in under thirty seconds.";
  await fillTyped(editor.getByLabel(/description/i), newDesc);
  await editor.getByRole("button", { name: "Save requirement" }).click({ timeout: 20_000 });
  await expect(editor.getByLabel(/description/i)).toHaveValue(newDesc, { timeout: 15_000 });
  await expect(editor).toContainText("version 6", { timeout: 15_000 });

  await baselinePanel
    .getByRole("button", { name: "Compare baseline MVP baseline" })
    .click({ timeout: 20_000 });
  const compareRegion = baselinePanel.getByLabel(/baseline comparison/i);
  await expect(compareRegion).toContainText("REQ-001", { timeout: 15_000 });
  await expect(compareRegion).toContainText("Changed: 1", { timeout: 15_000 });

  // History: diff v1 -> current shows the statement change.
  const historyPanel = workbench.getByLabel("Requirement history", { exact: true });
  await expect(historyPanel.getByRole("button", { name: "View version 1" })).toBeVisible({
    timeout: 15_000,
  });
  await historyPanel
    .getByLabel("Diff from version", { exact: true })
    .selectOption("1", { timeout: 20_000 });
  await historyPanel.getByRole("button", { name: "Show diff" }).click({ timeout: 20_000 });
  await expect(historyPanel.getByLabel(/revision diff/i)).toContainText("statement", {
    timeout: 15_000,
  });

  // Restore v1 copy-forward: description reverts, history rows remain.
  await historyPanel.getByRole("button", { name: "Restore version 1" }).click({ timeout: 20_000 });
  await expect(editor.getByLabel(/description/i)).toHaveValue(descA, { timeout: 20_000 });
  await expect(historyPanel.getByRole("button", { name: "View version 1" })).toBeVisible({
    timeout: 15_000,
  });

  // Impact preview: B + evidence flagged; nothing written.
  const bBefore = (await (
    await request.get(`${API}/requirements/${reqBId}`, { headers })
  ).json()) as {
    version: number;
  };
  const impactPanel = workbench.getByLabel(/impact analysis/i);
  await fillTyped(impactPanel.getByLabel("Proposed title", { exact: true }), "Renamed booking");
  await impactPanel.getByRole("button", { name: "Preview impact" }).click({ timeout: 20_000 });
  const impactResult = impactPanel.getByLabel(/impact preview result/i);
  await expect(impactResult).toContainText("REQ-002", { timeout: 15_000 });
  await expect(impactResult).toContainText("Nothing was written", { timeout: 15_000 });
  const bAfter = (await (
    await request.get(`${API}/requirements/${reqBId}`, { headers })
  ).json()) as {
    version: number;
  };
  expect(bAfter.version).toBe(bBefore.version);

  // API-level invariants: immutable review rows + frozen baseline snapshot.
  const reviewsRes = await request.get(`${API}/requirements/${reqAId}/reviews`, { headers });
  const reviewActions = ((await reviewsRes.json()) as Array<{ action: string }>).map(
    (r) => r.action,
  );
  expect(reviewActions).toContain("SUBMITTED");
  expect(reviewActions).toContain("APPROVED");

  const baselinesRes = await request.get(`${API}/projects/${projectId}/requirements/baselines`, {
    headers,
  });
  const baselines = (await baselinesRes.json()) as Array<{ id: string }>;
  const baselineRes = await request.get(`${API}/requirements/baselines/${baselines[0]!.id}`, {
    headers,
  });
  const baseline = (await baselineRes.json()) as {
    items: Array<{ reqKey: string; title: string }>;
  };
  const frozen = baseline.items.find((i) => i.reqKey === "REQ-001");
  expect(frozen?.title).toBe(titleA);

  // Anonymous governance calls are rejected.
  const anon = await request.post(`${API}/requirements/${reqAId}/reviews`, {
    data: { action: "SUBMITTED" },
  });
  expect(anon.status()).toBe(401);
});

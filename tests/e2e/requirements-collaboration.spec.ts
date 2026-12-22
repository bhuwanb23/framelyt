import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave G (3.8.20) — collaboration & advanced UX through the studio:
 * comments (+resolve), reviewer assignment from workspace members, bulk
 * lifecycle transition, requirement branches (add override → compare →
 * selective merge into canonical), saved filters (save → clear → apply),
 * and the activity timeline surfacing the comment. Seeded via API.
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

test("requirements collaboration: comments, assignment, bulk, branches, saved filters, activity", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `req-c-${stamp}@example.com`;
  const wsName = `ReqC WS ${stamp}`;
  const userName = "Req C User";

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), userName);
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Collab Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Collab Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  type Req = { id: string; key: string };
  const aRes = await request.post(`${API}/projects/${projectId}/requirements`, {
    headers,
    data: {
      title: "Patient books an appointment",
      description: "The system shall let a patient book an appointment quickly.",
      reqType: "FUNCTIONAL",
    },
  });
  const reqA = (await aRes.json()) as Req;
  const bRes = await request.post(`${API}/projects/${projectId}/requirements`, {
    headers,
    data: {
      title: "Clinic sends confirmation",
      description: "The system shall email the patient a confirmation after booking.",
      reqType: "FUNCTIONAL",
    },
  });
  const reqB = (await bRes.json()) as Req;
  expect(reqA.key).toBe("REQ-001");
  expect(reqB.key).toBe("REQ-002");

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Requirements", exact: true })
    .click({ timeout: 20_000 });
  const workspace = page.getByLabel(/requirements workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/requirements navigator/i);
  const workbench = workspace.getByLabel(/requirements workbench/i);
  const list = navigator.getByLabel(/requirement list/i);
  await expect(list).toContainText("REQ-001", { timeout: 15_000 });
  await list
    .getByRole("button", { name: /^REQ-001 Patient books an appointment/ })
    .click({ timeout: 20_000 });

  // --- Comments: post, see it, resolve it.
  const commentsPanel = workbench.getByLabel("Requirement comments", { exact: true });
  await fillTyped(commentsPanel.getByLabel(/comment text/i), "Please review this booking flow");
  await commentsPanel.getByRole("button", { name: "Add comment" }).click({ timeout: 20_000 });
  await expect(commentsPanel).toContainText("Please review this booking flow", {
    timeout: 15_000,
  });
  await commentsPanel
    .getByRole("button", { name: /Resolve comment/ })
    .first()
    .click({ timeout: 20_000 });
  await expect(commentsPanel).toContainText("resolved", { timeout: 15_000 });

  // --- Reviewer assignment from workspace members.
  const reviewPanel = workbench.getByLabel("Requirement review", { exact: true });
  const assigneeSelect = reviewPanel.getByLabel("Assigned reviewer", { exact: true });
  await expect(assigneeSelect).toContainText(email, { timeout: 15_000 });
  await assigneeSelect.selectOption({ label: `${userName} (${email})` }, { timeout: 20_000 });
  await expect
    .poll(
      async () => {
        const r = await request.get(`${API}/requirements/${reqA.id}`, { headers });
        return ((await r.json()) as { assignedReviewerId: string | null }).assignedReviewerId;
      },
      { timeout: 15_000 },
    )
    .toBeTruthy();

  // --- Bulk transition: REQ-002 -> SUBMITTED.
  const bulkPanel = workbench.getByLabel("Bulk operations", { exact: true });
  await bulkPanel.getByLabel("Bulk select REQ-002", { exact: true }).check({ timeout: 20_000 });
  await bulkPanel.getByLabel(/move selected to/i).selectOption("SUBMITTED", { timeout: 20_000 });
  await bulkPanel.getByRole("button", { name: "Apply bulk transition" }).click({ timeout: 20_000 });
  await expect(bulkPanel).toContainText("Moved 1 requirement(s) to SUBMITTED", {
    timeout: 15_000,
  });

  // --- Branches: create, add override item, merge selected into canonical.
  const branchesPanel = workbench.getByLabel("Requirement branches", { exact: true });
  await fillTyped(branchesPanel.getByLabel(/branch name/i), "mvp-minimal");
  await branchesPanel.getByRole("button", { name: "Create branch" }).click({ timeout: 20_000 });
  const branchBtn = branchesPanel.getByRole("button", { name: /Branch mvp-minimal/ });
  await expect(branchBtn).toBeVisible({ timeout: 15_000 });
  await branchBtn.click({ timeout: 20_000 });
  const branchDetail = branchesPanel.getByLabel(/branch detail/i);
  await expect(branchDetail).toBeVisible({ timeout: 15_000 });
  await branchDetail
    .getByLabel("Requirement", { exact: true })
    .selectOption({ label: "REQ-001 Patient books an appointment" }, { timeout: 20_000 });
  await branchDetail
    .getByLabel(/scope override/i)
    .selectOption("OUT_OF_SCOPE", { timeout: 20_000 });
  await branchDetail.getByRole("button", { name: "Add to branch" }).click({ timeout: 20_000 });
  await expect(branchDetail).toContainText("REQ-001", { timeout: 15_000 });
  await expect(branchDetail).toContainText("override", { timeout: 15_000 });
  await branchDetail.getByLabel("Merge item REQ-001", { exact: true }).check({ timeout: 20_000 });
  await branchDetail
    .getByRole("button", { name: "Merge selected items" })
    .click({ timeout: 20_000 });
  await expect(branchesPanel).toContainText("Merged 1 item(s)", { timeout: 15_000 });
  const afterMerge = await request.get(`${API}/requirements/${reqA.id}`, { headers });
  expect(((await afterMerge.json()) as { scope: string }).scope).toBe("OUT_OF_SCOPE");

  // --- Saved filters: save current (search=Patient), clear, apply.
  const filtersPanel = workbench.getByLabel("Saved filters", { exact: true });
  await fillTyped(navigator.getByLabel(/search requirements/i), "books");
  await expect(list).toContainText("REQ-001", { timeout: 15_000 });
  await fillTyped(filtersPanel.getByLabel(/saved filter name/i), "booking-search");
  await filtersPanel
    .getByRole("button", { name: "Save current filters" })
    .click({ timeout: 20_000 });
  await expect(filtersPanel).toContainText("booking-search", { timeout: 15_000 });
  await navigator.getByLabel(/search requirements/i).fill("");
  await expect(list.getByRole("button", { name: /^REQ-002/ })).toBeVisible({ timeout: 15_000 });
  await filtersPanel
    .getByRole("button", { name: "Apply filter booking-search" })
    .click({ timeout: 20_000 });
  await expect(list).toContainText("REQ-001", { timeout: 15_000 });
  await expect(list.getByRole("button", { name: /^REQ-002/ })).toHaveCount(0, {
    timeout: 15_000,
  });

  // --- Activity timeline surfaces the comment (reselect to refetch).
  await navigator.getByLabel(/search requirements/i).fill("");
  await expect(list.getByRole("button", { name: /^REQ-002/ })).toBeVisible({ timeout: 15_000 });
  await list.getByRole("button", { name: /^REQ-002/ }).click({ timeout: 20_000 });
  await list.getByRole("button", { name: /^REQ-001/ }).click({ timeout: 20_000 });
  const historyPanel = workbench.getByLabel("Requirement history", { exact: true });
  const timeline = historyPanel.getByLabel(/activity timeline/i);
  await expect(timeline).toContainText("COMMENT", { timeout: 15_000 });
});

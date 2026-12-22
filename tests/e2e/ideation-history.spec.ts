import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.7 Wave F (3.7.17–3.7.18) — evolution history, decisions,
 * collaboration (fake provider): capture idea → brainstorm concept → edit
 * (v2) → diff → decision SELECTED → comment + resolve → idea status move →
 * restore copy-forward; API asserts on revisions/decisions/comments/activity.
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

test("ideation history: revisions, diff, decision, comments, activity, restore", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `ideation-f-${stamp}@example.com`;
  const wsName = `IdeationF WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Ideation F User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "History Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("History Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Ideation", exact: true })
    .click({ timeout: 20_000 });
  const workspace = page.getByLabel(/ideation workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/ideation navigator/i);
  const workbench = workspace.getByLabel(/ideation workbench/i);

  await fillSettled(navigator.getByLabel(/idea title/i), "Dental booking assistant");
  await fillSettled(
    navigator.getByLabel(/raw description/i),
    "Small dental clinics lose receptionist hours to phone rebooking.",
  );
  await navigator.getByRole("button", { name: /capture idea/i }).click({ timeout: 20_000 });
  await expect(workbench).toContainText("Dental booking assistant", { timeout: 15_000 });

  const conceptsPanel = workbench.getByLabel(/idea concepts/i);
  await conceptsPanel
    .getByRole("button", { name: /brainstorm alternatives/i })
    .click({ timeout: 20_000 });
  await expect(conceptsPanel.getByLabel(/brainstorm preview/i)).toBeVisible({ timeout: 60_000 });
  await conceptsPanel
    .getByRole("button", { name: /create selected concepts/i })
    .click({ timeout: 20_000 });
  await expect(conceptsPanel.getByLabel(/concept list/i)).toContainText("Option A (fake AI)", {
    timeout: 15_000,
  });

  // Edit concept title → version 2 snapshot
  await conceptsPanel
    .getByRole("button", { name: /edit concept Option A \(fake AI\)/i })
    .click({ timeout: 20_000 });
  const editForm = conceptsPanel.getByLabel(/edit concept form/i);
  await fillSettled(editForm.getByLabel(/concept title/i), "Option A refined");
  await editForm.getByRole("button", { name: /save concept/i }).click({ timeout: 20_000 });
  await expect(conceptsPanel.getByLabel(/concept list/i)).toContainText("Option A refined", {
    timeout: 15_000,
  });

  const historyPanel = workbench.getByLabel(/history, decisions and collaboration/i);
  const conceptBlock = historyPanel.getByLabel("History for Option A refined", { exact: true });
  await expect(conceptBlock).toBeVisible({ timeout: 15_000 });

  // Diff first→last shows the title change
  await conceptBlock
    .getByRole("button", { name: /diff revisions for Option A refined/i })
    .click({ timeout: 20_000 });
  await expect(conceptBlock.getByLabel(/diff for Option A refined/i)).toContainText(/title:/, {
    timeout: 15_000,
  });
  await expect(conceptBlock.getByLabel(/diff for Option A refined/i)).toContainText(
    /Option A refined/,
  );

  // Decision SELECTED with rationale → concept status SELECTED
  await conceptBlock.getByLabel(/decision outcome for Option A refined/i).selectOption("SELECTED");
  await fillSettled(
    conceptBlock.getByLabel(/decision rationale for Option A refined/i),
    "Strongest wedge after challenge review.",
  );
  await conceptBlock
    .getByRole("button", { name: /record decision for Option A refined/i })
    .click({ timeout: 20_000 });
  await expect(conceptBlock.getByLabel(/decisions for Option A refined/i)).toContainText(
    /SELECTED\./,
    {
      timeout: 15_000,
    },
  );
  await expect(conceptsPanel.getByLabel(/concept list/i)).toContainText(/SELECTED/, {
    timeout: 15_000,
  });

  // Comment + resolve
  await fillSettled(historyPanel.getByLabel(/new comment/i), "Please review the risks section.");
  await historyPanel.getByRole("button", { name: /post comment/i }).click({ timeout: 20_000 });
  await expect(historyPanel.getByLabel(/comments/i)).toContainText(
    "Please review the risks section.",
    {
      timeout: 15_000,
    },
  );
  await historyPanel
    .getByRole("button", { name: /resolve comment Please review the/i })
    .click({ timeout: 20_000 });
  await expect(historyPanel.getByLabel(/comments/i)).toContainText(/Resolved/, { timeout: 15_000 });

  // Idea status RAW → EXPLORING (legal), then restore idea v1 (copy-forward)
  await historyPanel.getByLabel(/idea review status/i).selectOption("EXPLORING");
  await historyPanel.getByRole("button", { name: /save idea status/i }).click({ timeout: 20_000 });
  await expect(workbench).toContainText(/EXPLORING/, { timeout: 15_000 });

  // ---- API spot-checks ----
  const ideasRes = await request.get(`${API}/projects/${projectId}/ideas`, { headers });
  const ideas = (await ideasRes.json()) as Array<{ id: string; version: number }>;
  const ideaId = ideas[0]?.id ?? "";

  const conceptsRes = await request.get(`${API}/ideas/${ideaId}/concepts`, { headers });
  const concepts = (await conceptsRes.json()) as Array<{
    id: string;
    title: string;
    status: string;
  }>;
  const conceptA = concepts.find((c) => c.title === "Option A refined");
  expect(conceptA?.status).toBe("SELECTED");

  const revsRes = await request.get(`${API}/concepts/${conceptA!.id}/revisions`, { headers });
  const revs = (await revsRes.json()) as Array<{ version: number }>;
  expect(revs.length).toBeGreaterThanOrEqual(3); // create, edit, decision-status

  const diffRes = await request.get(`${API}/concepts/${conceptA!.id}/revisions/1/diff/2`, {
    headers,
  });
  const diff = (await diffRes.json()) as Array<{ field: string; to: string }>;
  expect(diff.some((d) => d.field === "title" && d.to.includes("refined"))).toBe(true);

  const decisionsRes = await request.get(`${API}/concepts/${conceptA!.id}/decisions`, { headers });
  const decisions = (await decisionsRes.json()) as Array<{ outcome: string; rationale: string }>;
  expect(decisions[0]?.outcome).toBe("SELECTED");
  expect(decisions[0]?.rationale).toContain("challenge review");

  const commentsRes = await request.get(`${API}/ideas/${ideaId}/comments`, { headers });
  const comments = (await commentsRes.json()) as Array<{ body: string; resolvedAt: string | null }>;
  expect(comments[0]?.resolvedAt).toBeTruthy();

  const activityRes = await request.get(`${API}/ideas/${ideaId}/activity`, { headers });
  const activity = (await activityRes.json()) as Array<{ action: string }>;
  expect(activity.some((a) => a.action === "concept.selected")).toBe(true);
  expect(activity.some((a) => a.action === "idea.created")).toBe(true);

  // Restore idea v1 → new version, title unchanged (was never edited) but version bumps + snapshot added.
  const beforeRes = await request.get(`${API}/ideas/${ideaId}/revisions`, { headers });
  const before = (await beforeRes.json()) as unknown[];
  const restoreRes = await request.post(`${API}/ideas/${ideaId}/revisions/1/restore`, { headers });
  expect(restoreRes.status()).toBe(201);
  const afterRes = await request.get(`${API}/ideas/${ideaId}/revisions`, { headers });
  const after = (await afterRes.json()) as unknown[];
  expect(after.length).toBe(before.length + 1);
});

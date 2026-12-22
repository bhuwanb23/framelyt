import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.7 Wave C (3.7.8–3.7.11) — branching, Challenge Mode, comparison,
 * prioritization (fake provider): capture idea → brainstorm 2 concepts →
 * branch → variant + promote → challenge merge → compare + human override →
 * deterministic priorities refresh.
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

test("ideation evaluate: branch, variant promote, challenge, compare, priorities", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `ideation-c-${stamp}@example.com`;
  const wsName = `IdeationC WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Ideation C User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Studio Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Studio Project").first()).toBeVisible({ timeout: 15_000 });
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
  const brainstormPanel = conceptsPanel.getByLabel(/brainstorm preview/i);
  await expect(brainstormPanel).toBeVisible({ timeout: 60_000 });
  await brainstormPanel
    .getByRole("button", { name: /create selected concepts/i })
    .click({ timeout: 20_000 });
  await expect(conceptsPanel.getByLabel(/concept list/i)).toContainText("Option A (fake AI)", {
    timeout: 15_000,
  });

  // ---- Branch ----
  const branchPanel = workbench.getByLabel(/branches and variants/i);
  await fillSettled(branchPanel.getByLabel(/branch title/i), "Mobile-first line");
  await fillSettled(branchPanel.getByLabel(/branch summary/i), "Explore a mobile-only wedge");
  await branchPanel.getByRole("button", { name: /create branch/i }).click({ timeout: 20_000 });
  await expect(branchPanel.getByLabel(/branch list/i)).toContainText("Mobile-first line", {
    timeout: 15_000,
  });

  // ---- Variant + promote ----
  await fillSettled(branchPanel.getByLabel(/variant title/i), "Team edition");
  await fillSettled(
    branchPanel.getByLabel(/variant description/i),
    "Shared inbox edition for front desks with several receptionists.",
  );
  await branchPanel.getByRole("button", { name: /create variant/i }).click({ timeout: 20_000 });
  await expect(branchPanel).toContainText("Team edition", { timeout: 15_000 });
  // Variant list loads on demand per concept; promote from the loaded row.
  await branchPanel
    .getByRole("button", { name: /load variants for Option A/i })
    .click({ timeout: 20_000 });
  await branchPanel
    .getByRole("button", { name: /promote variant Team edition/i })
    .click({ timeout: 20_000 });
  await expect(conceptsPanel.getByLabel(/concept list/i)).toContainText("Team edition", {
    timeout: 15_000,
  });

  // ---- Challenge Mode (deterministic + AI merged) ----
  const evaluatePanel = workbench.getByLabel(/evaluate concepts/i);
  await evaluatePanel
    .getByRole("button", { name: /challenge Option A/i })
    .click({ timeout: 20_000 });
  const findings = evaluatePanel.getByLabel(/challenge findings for Option A \(fake AI\)/i);
  await expect(findings).toBeVisible({ timeout: 60_000 });
  await expect(findings).toContainText(/Unproven willingness to pay/); // AI finding (fake)
  await expect(findings).toContainText(/No evidence attached/); // deterministic check

  // ---- Comparison + human override ----
  await evaluatePanel.getByLabel(/compare Option A \(fake AI\)/i).click({ timeout: 20_000 });
  await evaluatePanel.getByLabel(/compare Option B \(fake AI\)/i).click({ timeout: 20_000 });
  await evaluatePanel.getByRole("button", { name: /run comparison/i }).click({ timeout: 20_000 });
  const results = evaluatePanel.getByLabel(/comparison results/i);
  await expect(results).toBeVisible({ timeout: 60_000 });
  await expect(results).toContainText(/Problem clarity/);

  const humanInput = results.getByRole("textbox", {
    name: /human score for Problem clarity on Option A/i,
  });
  await fillSettled(humanInput, "9");
  await results
    .getByRole("button", { name: /save human score for Problem clarity on Option A/i })
    .click({ timeout: 20_000 });
  await expect(results).toContainText(/You 9/, { timeout: 15_000 });

  // ---- Priorities (deterministic; human score 9 lifts Option A mean) ----
  await evaluatePanel
    .getByRole("button", { name: /refresh priorities/i })
    .click({ timeout: 20_000 });
  const ranking = evaluatePanel.getByLabel(/priority ranking/i);
  await expect(ranking).toBeVisible({ timeout: 15_000 });
  await expect(ranking).toContainText(/Option A \(fake AI\)/);

  // ---- API spot-checks ----
  const ideasRes = await request.get(`${API}/projects/${projectId}/ideas`, { headers });
  const ideas = (await ideasRes.json()) as Array<{ id: string }>;
  const ideaId = ideas[0]?.id ?? "";
  const branchesRes = await request.get(`${API}/ideas/${ideaId}/branches`, { headers });
  expect(branchesRes.status()).toBe(200);
  expect(((await branchesRes.json()) as unknown[]).length).toBe(1);
  const prioritiesRes = await request.get(`${API}/ideas/${ideaId}/priorities`, { headers });
  expect(prioritiesRes.status()).toBe(200);
  const priorities = (await prioritiesRes.json()) as Array<{ title: string; priority: number }>;
  expect(priorities.length).toBe(3); // Option A, Option B, promoted Team edition
  expect(priorities[0]?.title).toBeTruthy();
});

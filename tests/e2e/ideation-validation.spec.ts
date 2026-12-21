import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.7 Wave D (3.7.12–3.7.13) — assumptions/hypotheses/validation
 * (fake provider): capture idea → brainstorm concept → extract assumptions
 * preview + save → add hypothesis → AI validation plan + save → complete
 * experiment + capture learning → priorities reflect completed experiment.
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

test("ideation validation: assumptions, hypothesis, experiments, learning", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `ideation-d-${stamp}@example.com`;
  const wsName = `IdeationD WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Ideation D User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Validation Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Validation Project").first()).toBeVisible({ timeout: 15_000 });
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

  const validationPanel = workbench.getByLabel(/validate concepts/i);
  const blockA = validationPanel.getByLabel("Validation for Option A (fake AI)", { exact: true });
  await expect(blockA).toBeVisible({ timeout: 15_000 });

  // ---- Assumption extraction preview → save ----
  await blockA
    .getByRole("button", { name: /extract assumptions for Option A/i })
    .click({ timeout: 20_000 });
  const extractPanel = blockA.getByLabel(/assumption extraction preview for Option A/i);
  await expect(extractPanel).toBeVisible({ timeout: 60_000 });
  await expect(extractPanel).toContainText(/face this problem weekly/);
  await extractPanel
    .getByRole("button", { name: /save extracted assumptions for Option A/i })
    .click({ timeout: 20_000 });
  await expect(
    blockA.getByLabel("Assumptions for Option A (fake AI)", { exact: true }),
  ).toContainText(/OPEN/, { timeout: 15_000 });

  // ---- Manual hypothesis ----
  await fillSettled(
    blockA.getByLabel(/new hypothesis for Option A \(fake AI\)/i),
    "Receptionists will delegate rebooking calls to the assistant",
  );
  await blockA
    .getByRole("button", { name: /add hypothesis to Option A/i })
    .click({ timeout: 20_000 });
  await expect(
    blockA.getByLabel("Hypotheses for Option A (fake AI)", { exact: true }),
  ).toContainText("delegate rebooking calls", { timeout: 15_000 });

  // ---- AI validation plan preview → save ----
  await blockA
    .getByRole("button", { name: /plan validation for Option A/i })
    .click({ timeout: 20_000 });
  const planPanel = blockA.getByLabel(/validation plan preview for Option A/i);
  await expect(planPanel).toBeVisible({ timeout: 60_000 });
  await expect(planPanel).toContainText(/Fake validation experiment/);
  await planPanel
    .getByRole("button", { name: /save planned experiments for Option A/i })
    .click({ timeout: 20_000 });
  const experimentsRegion = blockA.getByLabel("Experiments for Option A (fake AI)", {
    exact: true,
  });
  await expect(experimentsRegion).toContainText("Fake validation experiment (test)", {
    timeout: 15_000,
  });

  // ---- Complete + learning capture ----
  await experimentsRegion
    .getByLabel(/experiment status for Fake validation experiment \(test\)/i)
    .selectOption("COMPLETED");
  await fillSettled(
    experimentsRegion.getByRole("textbox", {
      name: /learning for Fake validation experiment \(test\)/i,
    }),
    "3 of 5 receptionists described the same painful step unprompted.",
  );
  await experimentsRegion
    .getByRole("button", { name: /save learning for Fake validation experiment \(test\)/i })
    .click({ timeout: 20_000 });
  await expect(experimentsRegion).toContainText(/same painful step unprompted/, {
    timeout: 15_000,
  });

  // ---- API spot-checks ----
  const ideasRes = await request.get(`${API}/projects/${projectId}/ideas`, { headers });
  const ideas = (await ideasRes.json()) as Array<{ id: string }>;
  const ideaId = ideas[0]?.id ?? "";
  const conceptsRes = await request.get(`${API}/ideas/${ideaId}/concepts`, { headers });
  const concepts = (await conceptsRes.json()) as Array<{ id: string; title: string }>;
  const conceptA = concepts.find((c) => c.title === "Option A (fake AI)");
  expect(conceptA).toBeTruthy();

  const assumptionsRes = await request.get(`${API}/concepts/${conceptA!.id}/assumptions`, {
    headers,
  });
  expect(assumptionsRes.status()).toBe(200);
  expect(((await assumptionsRes.json()) as unknown[]).length).toBe(2);

  const experimentsRes = await request.get(`${API}/concepts/${conceptA!.id}/experiments`, {
    headers,
  });
  const experiments = (await experimentsRes.json()) as Array<{
    title: string;
    status: string;
    learning: string | null;
  }>;
  const done = experiments.find((e) => e.title === "Fake validation experiment (test)");
  expect(done?.status).toBe("COMPLETED");
  expect(done?.learning).toContain("painful step");

  const prioritiesRes = await request.get(`${API}/ideas/${ideaId}/priorities`, { headers });
  const priorities = (await prioritiesRes.json()) as Array<{ drivers: string[] }>;
  expect(priorities.some((p) => p.drivers.some((d) => d.includes("completed experiment")))).toBe(
    true,
  );
});

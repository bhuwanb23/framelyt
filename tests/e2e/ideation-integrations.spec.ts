import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.7 Wave E (3.7.14–3.7.16) — canvas, evidence, research launch,
 * conversion (fake provider): capture idea → brainstorm concept → visualize
 * mind map (canvas linked + evidence health FRESH) → launch research →
 * convert preview → confirm DOCUMENT → convert REQUIREMENTS.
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

test("ideation integrations: visualize, evidence health, research launch, convert", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `ideation-e-${stamp}@example.com`;
  const wsName = `IdeationE WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Ideation E User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Integration Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Integration Project").first()).toBeVisible({ timeout: 15_000 });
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

  const panel = workbench.getByLabel(/canvas, evidence and conversion/i);
  const blockA = panel.getByLabel("Integrations for Option A (fake AI)", { exact: true });
  await expect(blockA).toBeVisible({ timeout: 15_000 });

  // ---- Visualize as mind map → canvas linked, evidence FRESH ----
  await blockA
    .getByRole("button", { name: /visualize Option A \(fake AI\) as mind map/i })
    .click({ timeout: 20_000 });
  await expect(blockA).toContainText(/Canvas linked/, { timeout: 15_000 });
  await blockA
    .getByRole("button", { name: /check evidence health for Option A/i })
    .click({ timeout: 20_000 });
  await expect(blockA.getByLabel(/evidence for Option A \(fake AI\)/i)).toContainText(/FRESH/, {
    timeout: 15_000,
  });

  // ---- Research launch from idea ----
  await panel
    .getByRole("button", { name: /launch research from this idea/i })
    .click({ timeout: 20_000 });
  await expect(panel).toContainText(/Research session created/, { timeout: 15_000 });

  // ---- Convert DOCUMENT: preview → confirm ----
  await blockA.getByLabel(/conversion target for Option A \(fake AI\)/i).selectOption("DOCUMENT");
  await blockA
    .getByRole("button", { name: /preview conversion for Option A/i })
    .click({ timeout: 20_000 });
  const previewPanel = blockA.getByLabel(/conversion preview for Option A/i);
  await expect(previewPanel).toBeVisible({ timeout: 15_000 });
  await expect(previewPanel).toContainText(/Product brief:/);
  await blockA
    .getByRole("button", { name: /confirm conversion for Option A/i })
    .click({ timeout: 20_000 });
  await expect(blockA).toContainText(/Converted artifact linked/, { timeout: 15_000 });

  // ---- Convert REQUIREMENTS ----
  await blockA
    .getByLabel(/conversion target for Option A \(fake AI\)/i)
    .selectOption("REQUIREMENTS");
  await blockA
    .getByRole("button", { name: /preview conversion for Option A/i })
    .click({ timeout: 20_000 });
  await expect(blockA.getByLabel(/conversion preview for Option A/i)).toContainText(
    /requirement candidate/,
  );
  await blockA
    .getByRole("button", { name: /confirm conversion for Option A/i })
    .click({ timeout: 20_000 });
  await expect(panel).toContainText(/requirement\(s\) created/, { timeout: 15_000 });

  // ---- API spot-checks ----
  const ideasRes = await request.get(`${API}/projects/${projectId}/ideas`, { headers });
  const ideas = (await ideasRes.json()) as Array<{ id: string }>;
  const ideaId = ideas[0]?.id ?? "";
  const conceptsRes = await request.get(`${API}/ideas/${ideaId}/concepts`, { headers });
  const concepts = (await conceptsRes.json()) as Array<{
    id: string;
    title: string;
    canvasArtifactId: string | null;
    convertedArtifactId: string | null;
    evidence: Array<{ kind: string }>;
  }>;
  const conceptA = concepts.find((c) => c.title === "Option A (fake AI)");
  expect(conceptA?.canvasArtifactId).toBeTruthy();
  expect(conceptA?.convertedArtifactId).toBeTruthy();
  expect(conceptA?.evidence.some((e) => e.kind === "CANVAS")).toBe(true);
  expect(conceptA?.evidence.some((e) => e.kind === "ARTIFACT")).toBe(true);
  expect(conceptA?.evidence.filter((e) => e.kind === "ENTITY").length).toBe(2);

  const healthRes = await request.get(`${API}/concepts/${conceptA?.id ?? ""}/evidence-health`, {
    headers,
  });
  expect(healthRes.status()).toBe(200);
  const health = (await healthRes.json()) as Array<{ status: string }>;
  expect(health.every((h) => h.status === "FRESH")).toBe(true);
});

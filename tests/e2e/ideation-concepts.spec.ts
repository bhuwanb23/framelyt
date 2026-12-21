import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.7 Wave B (3.7.5–3.7.7) — explore + brainstorm + concept development
 * (fake provider): capture idea → explore preview → brainstorm preview →
 * create selected concepts → edit a concept + status transition.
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

test("ideation concepts: explore, brainstorm, create, edit", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `ideation-b-${stamp}@example.com`;
  const wsName = `IdeationB WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Ideation B User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Booking Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Booking Project").first()).toBeVisible({ timeout: 15_000 });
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

  // ---- Explore preview (fake provider) ----
  await conceptsPanel.getByRole("button", { name: /explore with ai/i }).click({ timeout: 20_000 });
  const explorePanel = conceptsPanel.getByLabel(/explore preview/i);
  await expect(explorePanel).toBeVisible({ timeout: 60_000 });
  await expect(explorePanel).toContainText(/Narrow wedge/);

  // ---- Brainstorm preview → create selected ----
  await conceptsPanel
    .getByRole("button", { name: /brainstorm alternatives/i })
    .click({ timeout: 20_000 });
  const brainstormPanel = conceptsPanel.getByLabel(/brainstorm preview/i);
  await expect(brainstormPanel).toBeVisible({ timeout: 60_000 });
  await expect(brainstormPanel).toContainText(/Option A \(fake AI\)/);
  await brainstormPanel
    .getByRole("button", { name: /create selected concepts/i })
    .click({ timeout: 20_000 });
  await expect(conceptsPanel.getByLabel(/concept list/i)).toContainText("Option A (fake AI)", {
    timeout: 15_000,
  });
  await expect(conceptsPanel.getByLabel(/concept list/i)).toContainText("Option B (fake AI)");

  // API: concepts persisted under the idea.
  const ideasRes = await request.get(`${API}/projects/${projectId}/ideas`, { headers });
  const ideas = (await ideasRes.json()) as Array<{ id: string }>;
  const ideaId = ideas[0]?.id ?? "";
  const conceptsRes = await request.get(`${API}/ideas/${ideaId}/concepts`, { headers });
  expect(conceptsRes.status()).toBe(200);
  const concepts = (await conceptsRes.json()) as Array<{ title: string; status: string }>;
  expect(concepts.map((c) => c.title).sort()).toEqual(["Option A (fake AI)", "Option B (fake AI)"]);
  expect(concepts.every((c) => c.status === "DRAFT")).toBe(true);

  // ---- Edit a concept + legal status transition DRAFT → DEVELOPING ----
  await conceptsPanel
    .getByRole("button", { name: /edit concept Option A/i })
    .click({ timeout: 20_000 });
  const editForm = conceptsPanel.getByLabel(/edit concept form/i);
  await editForm.getByLabel(/concept status/i).selectOption("DEVELOPING");
  await editForm.getByRole("button", { name: /save concept/i }).click({ timeout: 20_000 });
  await expect(conceptsPanel.getByLabel(/concept list/i)).toContainText(/DEVELOPING/, {
    timeout: 15_000,
  });

  // Illegal transition via API is rejected (DEVELOPING → SELECTED is not legal).
  const conceptA = concepts.find((c) => c.title === "Option A (fake AI)");
  const badRes = await request.patch(
    `${API}/concepts/${(conceptA as { id?: string })?.id ?? "missing"}`,
    {
      headers,
      data: { status: "SELECTED", expectedVersion: 2 },
    },
  );
  expect([400, 409]).toContain(badRes.status());
});

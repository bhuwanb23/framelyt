import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.7 Wave A (3.7.3/3.7.4) — ideation workspace journey (fake provider):
 * register → workspace → project → Ideation nav → capture raw idea → AI
 * clarify preview (not persisted) → answer + save → clarifications visible →
 * API authz spot-checks (anon 401).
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

test("ideation workspace: capture idea, clarify preview, save answers", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `ideation-${stamp}@example.com`;
  const wsName = `Ideation WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Ideation User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "CRM Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("CRM Project").first()).toBeVisible({ timeout: 15_000 });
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

  // ---- Capture a raw idea ----
  await fillSettled(navigator.getByLabel(/idea title/i), "Clinic booking assistant");
  await fillSettled(
    navigator.getByLabel(/raw description/i),
    "Patients phone the clinic to book appointments and staff lose hours managing changes.",
  );
  await fillSettled(navigator.getByLabel(/problem area/i), "Appointment booking");
  await fillSettled(navigator.getByLabel(/target audience/i), "Small clinics");
  await navigator.getByRole("button", { name: /capture idea/i }).click({ timeout: 20_000 });
  await expect(workbench).toContainText("Clinic booking assistant", { timeout: 15_000 });
  await expect(workbench).toContainText("RAW", { timeout: 15_000 });

  // Persisted via API with status RAW.
  const listRes = await request.get(`${API}/projects/${projectId}/ideas`, { headers });
  expect(listRes.status()).toBe(200);
  const ideas = (await listRes.json()) as Array<{ title: string; status: string }>;
  expect(ideas.some((i) => i.title === "Clinic booking assistant" && i.status === "RAW")).toBe(
    true,
  );

  // ---- AI clarify preview (fake provider), then save answers ----
  await workbench.getByRole("button", { name: /clarify with ai/i }).click({ timeout: 20_000 });
  const preview = workbench.getByLabel(/clarification preview/i);
  await expect(preview).toBeVisible({ timeout: 60_000 });
  await expect(preview).toContainText(/Who exactly is this for/);
  await fillSettled(preview.getByLabel(/answer 1/i), "Clinic receptionists at small clinics.");
  await preview.getByRole("button", { name: /save answers/i }).click({ timeout: 20_000 });
  await expect(workbench.getByLabel(/saved clarifications/i)).toContainText(
    "Clinic receptionists at small clinics.",
    { timeout: 15_000 },
  );

  // ---- Authz spot-checks: anon 401 ----
  const anon = await request.get(`${API}/projects/${projectId}/ideas`);
  expect(anon.status()).toBe(401);
});

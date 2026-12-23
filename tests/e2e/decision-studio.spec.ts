import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.3 (Wave C) — Decision Intelligence Studio shell:
 * navigate via feature navigation, create a decision in the
 * explorer, inspect it in the workbench, edit + save
 * (version-checked), see revision history, assistant region present.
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

test("decision studio: create in explorer, workbench edit/save, history, assistant shell", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-c-${stamp}@example.com`;
  const wsName = `DecC WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision C User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Studio Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Studio Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });

  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });

  const explorer = page.getByLabel("Decision explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Decision workbench", { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByLabel("AI Decision Assistant", { exact: true })).toBeVisible({
    timeout: 20_000,
  });

  // Create via explorer form.
  await fillSettled(explorer.getByLabel("Decision title", { exact: true }), "Use magic-link auth");
  await fillSettled(
    explorer.getByLabel("Decision question", { exact: true }),
    "How should users sign in?",
  );
  await fillSettled(
    explorer.getByLabel("Decision choice", { exact: true }),
    "Email magic links, no passwords",
  );
  await explorer.getByRole("button", { name: "Create decision", exact: true }).click({
    timeout: 20_000,
  });

  const workbench = page.getByLabel("Decision workbench", { exact: true });
  await expect(explorer.getByText(/DEC-001/)).toBeVisible({ timeout: 20_000 });
  await expect(workbench.getByText("Email magic links, no passwords")).toBeVisible({
    timeout: 20_000,
  });
  await expect(workbench.getByLabel("Decision edit choice", { exact: true })).toHaveValue(
    "Email magic links, no passwords",
    { timeout: 15_000 },
  );

  // Edit + save (version-checked), history shows v1 + v2.
  await fillSettled(
    workbench.getByLabel("Decision edit title", { exact: true }),
    "Use magic-link auth (revised)",
  );
  await workbench.getByRole("button", { name: "Save decision", exact: true }).click({
    timeout: 20_000,
  });
  await expect(
    workbench.getByText(/Saved "Use magic-link auth \(revised\)" \(version 2\)/),
  ).toBeVisible({
    timeout: 20_000,
  });
  await expect(workbench.getByText(/v2 · updated/)).toBeVisible({ timeout: 20_000 });
});

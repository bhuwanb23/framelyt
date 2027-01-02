import { expect, test } from "@playwright/test";

// Wave 1 redesign (prototype_ui/html/landing.html + login.html): real-data
// landing telemetry, 3-way theme switch, prototype auth card.
test("landing: hero, real health telemetry, theme switch persists", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: /ai-native product development ide/i }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /open workspace/i }).first()).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Workspace" }),
  ).toBeVisible();

  // Health telemetry auto-checks on mount and re-checks on demand.
  await expect(page.getByText("Operational").first()).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: /check api health/i }).click();
  await expect(page.getByText(/^\d+ms$/).first()).toBeVisible({ timeout: 15000 });

  // Fix pass: studio features grid replaced the directory tiles.
  await expect(page.getByRole("link", { name: /research/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /roadmaps/i })).toBeVisible();

  // 3-way theme: dark applies, persists across reload.
  await page.getByRole("button", { name: /dark theme/i }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: /light theme/i }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("login: prototype card, password toggle, sign-up flow preserved", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/login");
  await expect(page.getByRole("heading", { name: /^login$/i })).toBeVisible();
  // Bare chrome (2027-01 shell unification): no site header/banner on
  // /login — the auth card carries the page alone.
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /framelyt home/i })).toHaveCount(0);

  // Password visibility toggle flips the input type.
  const password = page.getByLabel(/password/i);
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: /toggle visibility/i }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: /toggle visibility/i }).click();
  await expect(password).toHaveAttribute("type", "password");

  // Mode toggle reveals Name + Create account submit (sign-up flow intact).
  await page.getByRole("button", { name: /create an account/i }).click();
  await expect(page.getByRole("heading", { name: /create account/i })).toBeVisible();
  await page.getByLabel(/name/i).fill("Redesign User");
  await page.getByLabel(/email/i).fill(email);
  await password.fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
});

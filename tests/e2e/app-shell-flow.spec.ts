import { expect, test, type Page } from "@playwright/test";

// 2027-01 broken-flow fix: persistent AppFrame shell (RouteShell-owned),
// app-level ⌘K palette, create-workspace modal, session-aware header.

const WEB = "http://localhost:3000";
let seq = 0;
const uniq = (): string => `${Date.now()}-${seq++}`;

async function signUpViaUi(page: Page, name: string, email: string): Promise<void> {
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(name);
  await page.getByLabel(/email/i).first().fill(email);
  await page
    .getByLabel(/password/i)
    .first()
    .fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
}

async function freshSignedInPage(page: Page): Promise<void> {
  await page.goto(`${WEB}/settings`);
  await expect(page).toHaveURL(/\/login\?callbackUrl=/, { timeout: 20_000 });
  await signUpViaUi(page, "Flow User", `flow-${uniq()}@example.com`);
  await expect(page).toHaveURL(/\/settings/, { timeout: 20_000 });
  await expect(page.getByTestId("settings-section-notifications")).toBeVisible({
    timeout: 20_000,
  });
}

test("palette: ⌘K opens on settings, filters to a section, Enter navigates", async ({ page }) => {
  test.setTimeout(180_000);
  await freshSignedInPage(page);

  await page.keyboard.press("Control+k");
  const palette = page.getByTestId("app-command-palette");
  await expect(palette).toBeVisible();
  const input = palette.getByLabel(/search commands/i);
  await expect(input).toBeFocused();

  await input.fill("Appearance");
  const option = palette.getByRole("option", { name: /settings — appearance/i });
  await expect(option).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/section=appearance/);
  await expect(page.getByTestId("app-command-palette")).toHaveCount(0);
  await expect(page.getByTestId("settings-section-appearance")).toBeVisible({ timeout: 20_000 });

  // The topbar search button opens it too; Esc closes.
  await page.getByRole("button", { name: /ask or type a command/i }).click();
  await expect(page.getByTestId("app-command-palette")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("app-command-palette")).toHaveCount(0);
});

test("create modal: New Workspace from settings lands in the new workspace home", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await freshSignedInPage(page);

  const name = `Flow WS ${uniq()}`;
  await page.getByRole("button", { name: /new workspace/i }).click();
  const dialog = page.getByTestId("create-workspace-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("create-workspace-name-input").fill(name);
  await dialog.getByRole("button", { name: /create workspace/i }).click();

  await expect(page).toHaveURL(/\/workspace\/[a-z0-9]+$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 20_000 });
});

test("sidebar persists across pages; landing header is session-aware", async ({ page }) => {
  test.setTimeout(180_000);
  await freshSignedInPage(page);

  // Signed-in landing header: Settings present, Login gone.
  await page.goto(`${WEB}/`);
  const primary = page.getByRole("navigation", { name: "Primary" });
  await expect(primary.getByRole("link", { name: /^settings$/i })).toBeVisible({ timeout: 20_000 });
  await expect(primary.getByRole("link", { name: /^login$/i })).toHaveCount(0);

  // Collapse the rail on /workspace, navigate via rail to /settings:
  // the SAME shell instance must still be collapsed (no remount).
  await page
    .getByRole("link", { name: /open workspace/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.getByRole("button", { name: /collapse sidebar/i }).click();
  await expect(page.getByRole("button", { name: /expand sidebar/i })).toBeVisible();
  await page
    .getByRole("link", { name: /^settings$/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/settings/);
  await expect(page.getByRole("button", { name: /expand sidebar/i })).toBeVisible();
});

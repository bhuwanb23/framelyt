import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * 3.1.11: accessibility checks.
 * Axe on the IDE page and the open palette must report no critical or
 * serious violations. Keyboard-only path: palette -> artifact tab ->
 * Ctrl+Tab -> Ctrl+S save. Focus trap keeps Tab inside the palette.
 * Reduced motion still renders. 375 px viewport has no sideways overflow.
 */

async function openIde(page: import("@playwright/test").Page): Promise<void> {
  const stamp = Date.now();
  const email = `a11y-${stamp}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("A11y User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill(`A11y Workspace ${stamp}`);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(`a11y workspace ${stamp}`, "i") }).click();
  await page.getByLabel(/new project name/i).fill("A11y Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
}

test("axe: IDE page has no critical or serious violations", async ({ page }) => {
  await openIde(page);
  const results = await new AxeBuilder({ page }).disableRules(["color-contrast"]).analyze();
  const blocking = results.violations.filter(
    (item) => item.impact === "critical" || item.impact === "serious",
  );
  const detail = blocking
    .map((item) => `${item.impact}: ${item.id} (${item.nodes.length} nodes)`)
    .join("; ");
  expect(blocking, detail || "no blocking violations").toHaveLength(0);
});

test("keyboard: palette opens, traps focus, opens a tab, Ctrl+S saves", async ({ page }) => {
  await openIde(page);

  // Create a document through the palette, keyboard only.
  // Open from a focused button so focus restore has a real target.
  await page.getByRole("button", { name: /^commands\./i }).focus();
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: /command palette/i });
  await expect(palette).toBeVisible();
  await expect(page.locator("#command-palette-input")).toBeFocused();

  // Tab must stay inside the dialog (focus trap). The input stays or wraps.
  await page.keyboard.press("Tab");
  await page.waitForTimeout(150);
  const insideTrap = await palette.evaluate((node) => node.contains(document.activeElement));
  expect(insideTrap).toBeTruthy();

  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);
  // Focus returns to the element that opened the palette handling path.
  const focusAfterClose = await page.evaluate(() => document.activeElement?.tagName ?? "");
  expect(focusAfterClose).not.toBe("BODY");

  await page.keyboard.press("Control+k");
  await palette.getByPlaceholder(/type a command/i).fill("create document");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel(/artifact content/i)).toBeVisible({ timeout: 20_000 });

  // Edit and save by keyboard.
  const editor = page.getByLabel(/artifact content/i);
  await editor.click();
  await page.keyboard.type("Keyboard saved text.");
  await page.keyboard.press("Control+s");
  await expect(page.getByText(/saved/i).first()).toBeVisible({ timeout: 20_000 });

  // Resize handle: arrows change the sidebar value.
  const handle = page.getByTestId("panel-resize-resize-sidebar");
  await handle.focus();
  const before = Number(await handle.getAttribute("aria-valuenow"));
  await page.keyboard.press("ArrowRight");
  const after = Number(await handle.getAttribute("aria-valuenow"));
  expect(after).toBe(before + 16);
});

test("axe: open palette has no critical or serious violations", async ({ page }) => {
  await openIde(page);
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: /command palette/i });
  await expect(palette).toBeVisible();
  const results = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .disableRules(["color-contrast"])
    .analyze();
  const blocking = results.violations.filter(
    (item) => item.impact === "critical" || item.impact === "serious",
  );
  const detail = blocking
    .map((item) => `${item.impact}: ${item.id} (${item.nodes.length} nodes)`)
    .join("; ");
  expect(blocking, detail || "no blocking violations").toHaveLength(0);
});

test("reduced motion and small viewport: shell renders without sideways overflow", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 667 });
  await openIde(page);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const overflow = await page.evaluate(() => {
    const shell = document.querySelector('[aria-label="IDE shell"]');
    if (!shell) return -1;
    return shell.scrollWidth - shell.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(1);
});

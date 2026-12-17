import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * 3.2.15: advanced chat UX.
 * Keyboard-only Ask (Ctrl+L focus, Ctrl+Enter send) -> deterministic
 * suggestions -> save assistant answer as document draft + in-panel
 * preview (Escape closes) -> selected-text conversion to a requirement
 * draft -> /plan slash command by keyboard -> approve -> run -> activity
 * card. Axe: no critical/serious violations inside the assistant panel.
 */
test("advanced chat ux: keyboard flow, suggestions, save/preview, conversion, plan run, axe", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `chatux-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Ux User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Ux Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /ux workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("StudyLoop");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("StudyLoop").first()).toBeVisible({ timeout: 15_000 });

  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible({ timeout: 20_000 });
  const input = panel.getByLabel(/chat input/i);
  await expect(input).toBeVisible({ timeout: 20_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";

  // Deterministic suggestion: fresh project has no research sources.
  const evidenceChip = panel.getByRole("button", { name: /no research sources yet/i });
  await expect(evidenceChip).toBeVisible({ timeout: 20_000 });
  await evidenceChip.click();
  await expect(input).toHaveValue(/Find evidence in my workspace sources for:/);
  await input.fill("");

  // Keyboard: focus the mode group, Ctrl+L jumps to the composer,
  // Ctrl+Enter sends the Ask.
  await panel.getByRole("button", { name: /^ask$/i }).focus();
  await page.keyboard.press("Control+l");
  await expect(input).toBeFocused();
  const askPrompt =
    "Please review this selection target phrase for conversion carefully. What customer problems exist?";
  await page.keyboard.type(askPrompt);
  await page.keyboard.press("Control+Enter");
  // The user bubble (and any partial assistant text) proves the send landed.
  await expect(panel.getByText(/selection target phrase for conversion/).first()).toBeVisible({
    timeout: 30_000,
  });

  // Save the assistant answer as a document draft, preview it in-panel,
  // then close the preview with Escape.
  const saveButton = panel.getByRole("button", { name: /save as document draft/i }).first();
  await expect(saveButton).toBeVisible({ timeout: 30_000 });
  await saveButton.click();
  await expect(panel.getByText(/Saved as document draft/).first()).toBeVisible({
    timeout: 30_000,
  });
  await panel
    .getByRole("button", { name: /preview saved document/i })
    .first()
    .click();
  const preview = page.getByRole("region", { name: /artifact preview/i });
  await expect(preview).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);

  // Selected-text conversion: select the typed phrase, then convert it
  // into a DRAFT requirement (never a silent canonical write).
  await panel.evaluate((root) => {
    const token = "selection target phrase for conversion";
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node.textContent ?? "";
      const index = text.indexOf(token);
      if (index >= 0) {
        range.setStart(node, index);
        range.setEnd(node, index + token.length);
        break;
      }
    }
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    root
      .querySelector('textarea[aria-label="Chat input"]')
      ?.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  const convertButton = panel.getByRole("button", { name: /convert selection to requirement/i });
  await expect(convertButton).toBeVisible({ timeout: 20_000 });
  await convertButton.click();
  await expect(panel.getByText(/Requirement draft created/).first()).toBeVisible({
    timeout: 30_000,
  });

  // The conversion really persisted as a DRAFT requirement.
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const entitiesRes = await request.get(
    `http://localhost:4000/api/v1/projects/${projectId}/entities?type=REQUIREMENT&status=DRAFT`,
    { headers },
  );
  expect(entitiesRes.ok()).toBeTruthy();
  const drafts = (await entitiesRes.json()) as Array<{ payload?: { statement?: string } }>;
  expect(
    drafts.some((d) => (d.payload?.statement ?? "").includes("selection target phrase")),
  ).toBeTruthy();

  // Keyboard Plan path: /plan via the slash menu (arrows + Enter),
  // Ctrl+Enter to send, then keyboard-activate Approve and Run.
  await page.keyboard.press("Control+l");
  await expect(input).toBeFocused();
  await page.keyboard.type("/plan");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.type("the onboarding problems for StudyLoop");
  await page.keyboard.press("Control+Enter");

  const approveButton = panel.getByRole("button", { name: /^approve plan$/i });
  await expect(approveButton).toBeVisible({ timeout: 60_000 });
  await approveButton.focus();
  await page.keyboard.press("Enter");
  await expect(panel.getByText(/^approved$/i).first()).toBeVisible({ timeout: 30_000 });

  const runButton = panel.getByRole("button", { name: /run with agent/i });
  await expect(runButton).toBeVisible({ timeout: 20_000 });
  await runButton.focus();
  await page.keyboard.press("Enter");

  // Activity card: completed steps + pending approvals from run events.
  await expect(panel.getByText(/completed steps:/i).first()).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText(/pending approvals:/i).first()).toBeVisible({ timeout: 20_000 });

  // Axe: assistant panel has no critical/serious violations.
  const results = await new AxeBuilder({ page })
    .include('aside[aria-label="AI assistant panel"]')
    .disableRules(["color-contrast"])
    .analyze();
  const blocking = results.violations.filter(
    (item) => item.impact === "critical" || item.impact === "serious",
  );
  const detail = blocking.map((item) => `${item.impact}: ${item.id}`).join("; ");
  expect(blocking, detail || "no blocking violations").toHaveLength(0);
});

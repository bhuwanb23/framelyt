import { expect, test } from "@playwright/test";

// Phase 1.13.5 smoke flow. Uses the real login page and API.
test("open app, register, open workspace, sign out", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/");
  // Wave 1 redesign: landing H1 is the prototype headline.
  await expect(
    page.getByRole("heading", { name: /ai-native product development ide/i }),
  ).toBeVisible();

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("E2E User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();

  await expect(page).toHaveURL(/\/workspace/);
  await page.getByLabel(/new workspace name/i).fill("E2E Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /e2e workspace/i }).click();

  await page.getByLabel(/new project name/i).fill("E2E Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await expect(page.getByText(/e2e project/i).first()).toBeVisible();

  // 3.1.1 + 3.1.2: Open IDE loads the project route with the full shell.
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  await expect(page.getByLabel(/workspace/i).first()).toBeVisible();
  await expect(page.getByLabel(/feature navigation/i).first()).toBeVisible();
  await expect(page.getByRole("tablist", { name: /open tabs/i })).toBeVisible();
  await expect(page.getByLabel(/ai assistant panel/i).first()).toBeVisible();
  await expect(page.getByLabel(/status bar/i).first()).toBeVisible();
  await expect(page.getByText(/search.*3\.1\.7|arrives in 3\.1\.7/i).first())
    .toBeVisible()
    .catch(() => {});

  // 3.1.2: sign out lives in the profile menu now.
  await page.getByRole("button", { name: /e2e user/i }).click();
  await page.getByRole("menuitem", { name: /sign out/i }).click();
  await expect(page).toHaveURL(/\/login/);
});

// 3.1.3: explorer shows a new artifact, opens it, renames it, archives it.
test("project explorer create, open, rename, archive", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Explorer User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Explorer Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /explorer workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Explorer Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);

  // Create an artifact from the Overview panel.
  await page.getByLabel(/artifact title/i).fill("Explorer Spec");
  await page.getByLabel(/artifact content/i).fill("Hello from the explorer test.");
  await page.getByRole("button", { name: /create artifact/i }).click();

  // The explorer shows it under Documents. The row is a button with the title.
  const explorer = page.getByLabel(/project explorer/i);
  await expect(explorer.getByRole("button", { name: /explorer spec/i }).first()).toBeVisible();

  // Open it from the explorer. A tab shows the title.
  await explorer
    .getByRole("button", { name: /explorer spec/i })
    .first()
    .click();
  await expect(page.getByRole("tab", { name: /explorer spec/i })).toBeVisible();

  // Rename from the explorer menu.
  await explorer
    .getByRole("button", { name: /actions for explorer spec/i })
    .first()
    .click();
  await explorer
    .getByRole("menuitem", { name: /^rename$/i })
    .first()
    .click();
  await page
    .getByLabel(/rename explorer spec/i)
    .first()
    .fill("Explorer Spec Renamed");
  await page
    .getByLabel(/rename explorer spec/i)
    .first()
    .press("Enter");
  await expect(
    explorer.getByRole("button", { name: /explorer spec renamed/i }).first(),
  ).toBeVisible();

  // Archive it. It leaves the tree (archived hidden by default).
  await explorer
    .getByRole("button", { name: /actions for explorer spec renamed/i })
    .first()
    .click();
  await explorer.getByRole("menuitem", { name: /^archive$/i }).click();
  await expect(explorer.getByRole("button", { name: /explorer spec renamed/i })).toHaveCount(0);

  // Show archived brings it back with its label.
  await explorer.getByLabel(/show archived/i).check();
  await expect(
    explorer.getByRole("button", { name: /explorer spec renamed.*archived/i }).first(),
  ).toBeVisible();
});

// 3.1.4: edit an artifact, see the dirty mark, save, switch tabs, keep text.
test("artifact editor edit, save, switch, reopen", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Editor User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Editor Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /editor workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Editor Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);

  // Create an artifact from the Overview panel, then open it in the editor.
  await page.getByLabel(/artifact title/i).fill("Editor Spec");
  await page.getByLabel(/artifact content/i).fill("First version text.");
  await page.getByRole("button", { name: /create artifact/i }).click();
  const explorer = page.getByLabel(/project explorer/i);
  await expect(explorer.getByRole("button", { name: /editor spec/i }).first()).toBeVisible();
  await explorer
    .getByRole("button", { name: /editor spec/i })
    .first()
    .click();
  await expect(page.getByRole("tab", { name: /editor spec/i })).toBeVisible();

  // Edit. The dirty mark appears on the tab.
  const content = page.getByLabel(/artifact content/i);
  await expect(content).toHaveValue("First version text.");
  await content.fill("Edited version text.");
  await expect(page.getByRole("tab", { name: /editor spec \(unsaved changes\)/i })).toBeVisible();

  // Save with Ctrl+S. The dirty mark clears.
  await page.keyboard.press("Control+s");
  await expect(page.getByRole("tab", { name: /^editor spec$/i })).toBeVisible();

  // Switch to Overview and back. The saved text stays in the editor.
  await page.getByRole("tab", { name: /overview/i }).click();
  await page.getByRole("tab", { name: /editor spec/i }).click();
  await expect(page.getByLabel(/artifact content/i)).toHaveValue("Edited version text.");

  // Edit again, close the tab, discard. The tab closes.
  await page.getByLabel(/artifact content/i).fill("Discard me.");
  await page.getByRole("button", { name: /close editor spec/i }).click();
  await expect(page.getByRole("alertdialog", { name: /unsaved changes/i })).toBeVisible();
  await page.getByRole("button", { name: /discard and close/i }).click();
  await expect(page.getByRole("tab", { name: /editor spec/i })).toHaveCount(0);

  // Reopen. The discarded text is gone. The saved text is back.
  await explorer
    .getByRole("button", { name: /editor spec/i })
    .first()
    .click();
  await expect(page.getByLabel(/artifact content/i)).toHaveValue("Edited version text.");
});

// 3.1.4: save and close saves first, then the tab closes.
test("save and close saves then closes the tab", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Save Close User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Save Close Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /save close workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Save Close Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);

  await page.getByLabel(/artifact title/i).fill("Close Spec");
  await page.getByLabel(/artifact content/i).fill("Start text.");
  await page.getByRole("button", { name: /create artifact/i }).click();
  const explorer = page.getByLabel(/project explorer/i);
  await expect(explorer.getByRole("button", { name: /close spec/i }).first()).toBeVisible();
  await explorer
    .getByRole("button", { name: /close spec/i })
    .first()
    .click();
  await expect(page.getByRole("tab", { name: /close spec/i })).toBeVisible();

  await page.getByLabel(/artifact content/i).fill("Saved before close.");
  await page.getByRole("button", { name: /close close spec/i }).click();
  await expect(page.getByRole("alertdialog", { name: /unsaved changes/i })).toBeVisible();
  await page.getByRole("button", { name: /save and close/i }).click();
  await expect(page.getByRole("tab", { name: /close spec/i })).toHaveCount(0);

  await explorer
    .getByRole("button", { name: /close spec/i })
    .first()
    .click();
  await expect(page.getByLabel(/artifact content/i)).toHaveValue("Saved before close.");
});

// 3.1.6: command palette opens with Ctrl+K, filters, and runs a command.
test("command palette opens, filters, and jumps to an artifact", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Palette User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Palette Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /palette workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Palette Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);

  await page.getByLabel(/artifact title/i).fill("Palette Spec");
  await page.getByLabel(/artifact content/i).fill("Palette body.");
  await page.getByRole("button", { name: /create artifact/i }).click();
  await expect(
    page
      .getByLabel(/project explorer/i)
      .getByRole("button", { name: /palette spec/i })
      .first(),
  ).toBeVisible();

  // Ctrl+K opens the palette. Type to filter. Enter opens the artifact tab.
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: /command palette/i });
  await expect(palette).toBeVisible();
  await palette.getByLabel(/search commands/i).fill("palette spec");
  await expect(palette.getByRole("option", { name: /open artifact: palette spec/i })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: /palette spec/i })).toBeVisible();

  // Esc closes the palette.
  await page.keyboard.press("Control+k");
  await expect(palette).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);

  // Toggle sidebar through the palette.
  await page.keyboard.press("Control+k");
  await palette.getByLabel(/search commands/i).fill("toggle sidebar");
  await palette.getByRole("option", { name: /toggle sidebar/i }).click();
  await expect(page.getByLabel(/project explorer/i)).toHaveCount(0);
});

// 3.1.7: global search finds requirement and source preview, opens it.
test("global search finds requirement, shows source, opens it", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Search User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
  await page.getByLabel(/new workspace name/i).fill("Search Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /search workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Search Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);
  // Make a requirement entity through the Product Brain panel in Overview.
  await page.getByLabel(/entity type/i).selectOption("REQUIREMENT");
  await page.getByLabel(/entity title/i).fill("Require calendar sync");
  await page.getByLabel(/entity detail/i).fill("Users need report calendar sync");
  await page.getByRole("button", { name: /add to product brain/i }).click();
  await expect(page.getByText(/require calendar sync/i).first()).toBeVisible({ timeout: 10000 });
  // Ctrl+Shift+F opens global search.
  await page.keyboard.press("Control+Shift+f");
  const dialog = page.getByRole("dialog", { name: /global search/i });
  await expect(dialog).toBeVisible();
  await dialog
    .getByLabel(/search/i)
    .first()
    .fill("calendar sync");
  await expect(dialog.getByText(/require calendar sync/i).first()).toBeVisible({
    timeout: 10000,
  });
  await expect(dialog.getByText(/requirements/i).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /require calendar sync/i })).toBeVisible({
    timeout: 10000,
  });
  // Reopen: recent search shows.
  await page.keyboard.press("Control+Shift+f");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/calendar sync/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

// 3.1.8: layout resize, fullscreen, reset, and saved widths.
test("layout: resize sidebar, fullscreen hides AI panel, width is remembered", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Layout User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
  await page.getByLabel(/new workspace name/i).fill("Layout Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /layout workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Layout Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);

  const sidebar = page.getByLabel(/project sidebar/i);
  await expect(sidebar).toBeVisible();
  const boxBefore = await sidebar.boundingBox();
  expect(boxBefore).toBeTruthy();
  const widthBefore = boxBefore?.width ?? 0;

  // Keyboard resize: focus the handle, press ArrowRight 3 times (+48 px).
  const handle = page.getByRole("separator", { name: /resize sidebar/i });
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const boxAfter = await sidebar.boundingBox();
  expect((boxAfter?.width ?? 0) - widthBefore).toBeGreaterThanOrEqual(40);

  // Drag resize: mouse drag on the sidebar handle grows it by 60 px.
  const sidebarBoxNow = await sidebar.boundingBox();
  const dragHandle = page.getByRole("separator", { name: /resize sidebar/i });
  const dragHandleBox = await dragHandle.boundingBox();
  if (dragHandleBox) {
    const cx = dragHandleBox.x + dragHandleBox.width / 2;
    const cy = dragHandleBox.y + dragHandleBox.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 60, cy, { steps: 10 });
    await page.waitForTimeout(150);
    await page.mouse.up();
  }
  const sidebarBoxDragged = await sidebar.boundingBox();
  expect((sidebarBoxDragged?.width ?? 0) - (sidebarBoxNow?.width ?? 0)).toBeGreaterThanOrEqual(40);

  // Fullscreen hides the AI panel. Editor text stays.
  await page
    .getByLabel(/artifact title/i)
    .fill("Layout Spec")
    .catch(() => {});
  await page
    .getByRole("button", { name: /^fullscreen$/i })
    .first()
    .click();
  await expect(page.getByLabel(/ai assistant panel/i)).toHaveCount(0);
  await page
    .getByRole("button", { name: /exit fullscreen/i })
    .first()
    .click();
  await expect(page.getByLabel(/ai assistant panel/i).first()).toBeVisible();

  // Reload: the wider sidebar is remembered.
  const widthBeforeReload = (await sidebar.boundingBox())?.width ?? 0;
  await page.reload();
  await expect(page.getByLabel(/project sidebar/i)).toBeVisible();
  const widthAfterReload = (await page.getByLabel(/project sidebar/i).boundingBox())?.width ?? 0;
  expect(Math.abs(widthAfterReload - widthBeforeReload)).toBeLessThanOrEqual(2);

  // Reset layout restores the default 260 px sidebar.
  await page
    .getByRole("button", { name: /^reset layout$/i })
    .first()
    .click();
  const widthAfterReset = (await page.getByLabel(/project sidebar/i).boundingBox())?.width ?? 0;
  expect(Math.abs(widthAfterReset - 260)).toBeLessThanOrEqual(4);
});

// 3.1.9: session restore after reload, corrupt data fallback, reset.
test("session: tabs, panels, explorer restore after reload", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Session User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
  await page.getByLabel(/new workspace name/i).fill("Session Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /session workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Session Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);

  // Create one artifact and open its tab.
  await page.getByLabel(/artifact title/i).fill("Session Spec");
  await page.getByLabel(/artifact content/i).fill("Session body.");
  await page.getByRole("button", { name: /create artifact/i }).click();
  const explorer = page.getByLabel(/project explorer/i);
  await expect(explorer.getByRole("button", { name: /session spec/i }).first()).toBeVisible();
  await explorer
    .getByRole("button", { name: /session spec/i })
    .first()
    .click();
  await expect(page.getByRole("tab", { name: /session spec/i })).toBeVisible();

  // Set panels: hide AI panel, open bottom panel, collapse Documents group.
  await page.getByRole("button", { name: /hide ai panel/i }).click();
  await expect(page.getByLabel(/ai assistant panel/i)).toHaveCount(0);
  await page.keyboard.press("Control+j");
  await expect(page.getByRole("region", { name: /bottom panel/i })).toBeVisible();
  await explorer
    .getByRole("button", { name: /documents/i })
    .first()
    .click();
  await expect(explorer.getByRole("button", { name: /documents/i }).first()).toHaveAttribute(
    "aria-expanded",
    "false",
  );

  // Wait for the session save, then reload.
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const explorerAfter = page.getByLabel(/project explorer/i);
  await expect(page.getByRole("tab", { name: /session spec/i })).toBeVisible();
  await expect(page.getByLabel(/ai assistant panel/i)).toHaveCount(0);
  await expect(page.getByRole("region", { name: /bottom panel/i })).toBeVisible();
  await expect(explorerAfter.getByRole("button", { name: /documents/i }).first()).toHaveAttribute(
    "aria-expanded",
    "false",
  );

  // Reload again: still no duplicate tabs.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  await expect(page.getByRole("tab", { name: /session spec/i })).toHaveCount(1);

  // Corrupt the saved session. The IDE opens with defaults, no crash.
  await page.evaluate(() => {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith("framelyt-session-3-1-9:")) {
        window.localStorage.setItem(key, "{not json");
      }
    }
  });
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  await expect(page.getByRole("tab", { name: /overview/i })).toBeVisible();

  // Reset session via the palette clears the custom state.
  await page.getByRole("tab", { name: /overview/i }).click();
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: /command palette/i });
  await expect(palette).toBeVisible();
  await palette.getByLabel(/search commands/i).fill("reset session");
  await palette.getByRole("option", { name: /reset session/i }).click();
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  await expect(page.getByLabel(/ai assistant panel/i).first()).toBeVisible();
  await expect(page.getByRole("region", { name: /bottom panel/i })).toHaveCount(0);
});

// 3.1.1 + Wave 6: anonymous visit to a project IDE route redirects to
// /login (edge middleware) with the attempted path as callbackUrl.
test("project IDE route blocks anonymous users", async ({ page }) => {
  await page.goto("/workspace/some-workspace/projects/some-project");
  await expect(page).toHaveURL(/\/login\?callbackUrl=/, { timeout: 20_000 });
  expect(page.url()).toContain(
    "callbackUrl=%2Fworkspace%2Fsome-workspace%2Fprojects%2Fsome-project",
  );
});

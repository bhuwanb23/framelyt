import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Stage 3.10: Execution Studio journey.
 * Manual create -> refine in editor -> READY/IN_PROGRESS, capture a
 * requirement, AI-decompose (preview -> confirm), accept an assignment
 * suggestion, block via dependency (advisory surfaced), complete + verify
 * (DONE distinct from VERIFIED), backlog view + drag reorder.
 */

async function openIde(page: Page): Promise<void> {
  const stamp = Date.now();
  const email = `exec-${stamp}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Execution User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill(`Exec Workspace ${stamp}`);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(`exec workspace ${stamp}`, "i") }).click();
  await page.getByLabel(/new project name/i).fill("Exec Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
}

async function openStudio(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^tasks$/i }).click();
  await expect(page.getByTestId("execution-studio")).toBeVisible({ timeout: 20_000 });
}

async function fillSettled(locator: Locator, value: string): Promise<void> {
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

async function selectSettled(locator: Locator, value: string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await locator.selectOption(value);
    try {
      await expect(locator).toHaveValue(value, { timeout: 5_000 });
      return;
    } catch {
      // Hydration reset the selection; retry.
    }
  }
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
}

async function fillTask(page: Page): Promise<void> {
  await fillSettled(page.getByTestId("editor-description"), "Users reset passwords securely");
  await fillSettled(
    page.getByTestId("editor-criteria"),
    "Token expires in 15 minutes\nEmail arrives",
  );
  await fillSettled(page.getByTestId("editor-estimate"), "8");
}

async function saveAndExpectStatus(page: Page, status: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.getByTestId("editor-save").click();
    try {
      await expect(page.getByTestId("editor-status")).toHaveValue(status, { timeout: 8_000 });
      return;
    } catch {
      // Pre-hydration click or a rejected gate; surface the alert if present.
      const alert = page.getByRole("alert").first();
      if (await alert.isVisible().catch(() => false)) {
        throw new Error(`save rejected: ${await alert.textContent()}`);
      }
    }
  }
  await expect(page.getByTestId("editor-status")).toHaveValue(status, { timeout: 20_000 });
}

test("execution studio: create, decompose, assign, block, complete+verify, backlog", async ({
  page,
}) => {
  test.setTimeout(900_000);
  await openIde(page);
  await openStudio(page);

  // Manual quick-create.
  await fillSettled(page.getByTestId("task-create-input"), "Reset password flow");
  await page.getByTestId("task-create-button").click();
  await expect(page.getByTestId("task-card-TASK-001")).toBeVisible({ timeout: 20_000 });

  // Refine in the editor and walk the lifecycle to IN_PROGRESS.
  await page.getByTestId("task-card-TASK-001").click();
  await expect(page.getByTestId("task-editor")).toBeVisible({ timeout: 20_000 });
  await fillTask(page);
  await page.getByTestId("editor-save").click();
  await expect(page.getByTestId("editor-title")).toHaveValue("Reset password flow", {
    timeout: 20_000,
  });
  await page.waitForTimeout(1500);
  await selectSettled(page.getByTestId("editor-status"), "READY");
  await saveAndExpectStatus(page, "READY");
  await selectSettled(page.getByTestId("editor-status"), "IN_PROGRESS");
  await saveAndExpectStatus(page, "IN_PROGRESS");

  // Seed an approved requirement via the API (brain capture surface).
  const projectId = /projects\/([^/]+)/.exec(page.url())?.[1];
  expect(projectId, "project id in IDE url").toBeTruthy();
  const seedStatus = await page.evaluate(async (pid) => {
    const res = await fetch(`http://localhost:4000/api/v1/projects/${pid}/entities`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "REQUIREMENT",
        title: "Users must be able to reset their passwords securely",
        payload: { statement: "Users must be able to reset their passwords securely" },
      }),
    });
    return res.status;
  }, projectId!);
  expect(seedStatus).toBe(201);

  // Reload so the studio brain list picks up the requirement, then decompose.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  await openStudio(page);
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const select = document.querySelector<HTMLSelectElement>(
            '[data-testid="capture-requirement-select"]',
          );
          return select?.options.length ?? 0;
        }),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(1);
  const reqValue = await page.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>(
      '[data-testid="capture-requirement-select"]',
    );
    return select?.options[1]?.value ?? "";
  });
  expect(reqValue, "requirement option present").toBeTruthy();
  await selectSettled(page.getByTestId("capture-requirement-select"), reqValue);
  await page.getByTestId("decompose-preview-button").click();
  await expect(page.getByTestId("decompose-preview")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("proposal-0")).toBeVisible();
  await page.getByTestId("decompose-confirm-button").click();
  await expect(page.getByText("Implement reset-token generation").first()).toBeVisible({
    timeout: 30_000,
  });

  // Open a decomposed task: accept the top assignment suggestion, save.
  await page.getByTestId("task-list").getByText("Implement reset-token generation").first().click();
  await expect(page.getByTestId("task-editor")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("assignment-suggestions")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("assignment-suggestions").getByRole("button").first().click();
  await page.getByTestId("editor-save").click();
  await expect(page.getByTestId("editor-assignee")).not.toHaveValue("", { timeout: 20_000 });

  // Dependency: this task is BLOCKED BY the manual TASK-001.
  // (Retry: the editor remounts on version change, which can wipe the select.)
  await selectSettled(page.getByTestId("dep-direction"), "BLOCKED_BY");
  let depAdded = false;
  for (let attempt = 0; attempt < 4 && !depAdded; attempt++) {
    const manualValue = await page.evaluate(() => {
      const select = document.querySelector<HTMLSelectElement>('[data-testid="dep-target"]');
      return [...(select?.options ?? [])].find((o) => o.text.includes("TASK-001"))?.value ?? "";
    });
    expect(manualValue, "TASK-001 dep option").toBeTruthy();
    await selectSettled(page.getByTestId("dep-target"), manualValue);
    await page
      .getByTestId("dep-add-button")
      .click({ timeout: 10_000 })
      .catch(() => undefined);
    try {
      await expect(page.getByTestId("dependencies-panel")).toContainText("Blocked by TASK-001", {
        timeout: 8_000,
      });
      depAdded = true;
    } catch {
      // Remount wiped the selection; retry the add.
    }
  }
  expect(depAdded, "dependency added").toBe(true);

  // Block TASK-001 (IN_PROGRESS -> BLOCKED); advisory appears on the dependent.
  await page.getByTestId("task-card-TASK-001").click();
  await expect(page.getByTestId("task-editor")).toBeVisible({ timeout: 20_000 });
  await selectSettled(page.getByTestId("editor-status"), "BLOCKED");
  await saveAndExpectStatus(page, "BLOCKED");

  await page.getByTestId("task-list").getByText("Implement reset-token generation").first().click();
  await expect(page.getByTestId("dependencies-panel")).toContainText(/Advisory: blocked by/, {
    timeout: 20_000,
  });

  // Complete the decomposed task, then verify with recorded evidence.
  for (const status of ["READY", "IN_PROGRESS", "IN_REVIEW", "DONE"]) {
    await selectSettled(page.getByTestId("editor-status"), status);
    await saveAndExpectStatus(page, status);
  }
  let verified = false;
  for (let attempt = 0; attempt < 4 && !verified; attempt++) {
    await selectSettled(page.getByTestId("verification-result"), "PASSED");
    await fillSettled(page.getByTestId("verification-evidence"), "CI run 42 green");
    await page
      .getByTestId("verification-record-button")
      .click({ timeout: 10_000 })
      .catch(() => undefined);
    try {
      await expect(page.getByTestId("verification-panel")).toContainText("CI run 42 green", {
        timeout: 8_000,
      });
      verified = true;
    } catch {
      // Editor remounted and wiped the evidence; refill + retry.
    }
  }
  expect(verified, "verification recorded").toBe(true);
  await expect(page.getByTestId("verification-panel")).toContainText("VERIFIED");

  // Backlog view: rows render with readiness, drag reorder changes order.
  await page.getByTestId("view-backlog").click();
  await expect(page.getByTestId("backlog-view")).toBeVisible({ timeout: 20_000 });
  const firstRow = page.getByTestId("backlog-view").locator("li").first();
  const secondRow = page.getByTestId("backlog-view").locator("li").nth(1);
  const beforeFirst = await firstRow.getAttribute("data-testid");
  await firstRow.dragTo(secondRow);
  await page.waitForTimeout(1000);
  const afterFirst = await page
    .getByTestId("backlog-view")
    .locator("li")
    .first()
    .getAttribute("data-testid");
  expect(afterFirst).not.toBe(beforeFirst);
});

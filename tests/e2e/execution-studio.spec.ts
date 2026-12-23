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

// --- 3.10.13 + 3.10.14: sprints and synchronized execution views ------------

async function boardDrag(page: Page, cardKey: string, targetStatus: string): Promise<void> {
  // Two phases with a beat between: React must commit the dragstart state
  // (dragged task id) before the drop handler reads it.
  await page.evaluate((from) => {
    const src = document.querySelector(`[data-testid="task-card-${from}"]`);
    if (!src) throw new Error("drag source missing");
    const dt = new DataTransfer();
    (window as unknown as { __boardDt?: DataTransfer }).__boardDt = dt;
    src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
  }, cardKey);
  await page.waitForTimeout(400);
  await page.evaluate((to) => {
    const dst = document.querySelector(`[data-testid="board-column-${to}"]`);
    const src = document.querySelector('[data-testid^="task-card-"]');
    if (!dst) throw new Error("drag target missing");
    const dt = (window as unknown as { __boardDt?: DataTransfer }).__boardDt ?? new DataTransfer();
    dst.dispatchEvent(
      new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }),
    );
    dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    src?.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt }));
  }, targetStatus);
}

test("execution studio: sprint lifecycle + board/calendar/timeline/my-tasks views stay in sync", async ({
  page,
}) => {
  test.setTimeout(900_000);
  // Dynamic current-month dates: the calendar opens on the current month.
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const sprintStart = `${ym}-01`;
  const sprintEnd = `${ym}-28`;
  const taskStart = `${ym}-10`;
  const taskDue = `${ym}-15`;

  await openIde(page);
  await openStudio(page);

  // Create + start a sprint from the Sprints panel.
  await fillSettled(page.getByTestId("sprint-name-input"), "E2E Sprint");
  await fillSettled(page.getByTestId("sprint-goal-input"), "Ship the dated task");
  await fillSettled(page.getByTestId("sprint-start-date"), sprintStart);
  await fillSettled(page.getByTestId("sprint-end-date"), sprintEnd);
  await fillSettled(page.getByTestId("sprint-capacity-input"), "40");
  await page.getByTestId("sprint-create-button").click();
  await expect(page.getByTestId("sprints-panel")).toContainText("E2E Sprint", { timeout: 20_000 });
  const sprintId = await page.evaluate(
    () =>
      [...document.querySelectorAll('[data-testid^="sprint-start-"]')]
        .find((el) => el.tagName === "BUTTON")
        ?.getAttribute("data-testid")
        ?.replace("sprint-start-", "") ?? "",
  );
  expect(sprintId, "sprint start button present").toBeTruthy();
  // Retry: a pre-hydration click is a no-op (known studio race).
  for (let attempt = 0; attempt < 4; attempt++) {
    await page
      .getByTestId(`sprint-start-${sprintId}`)
      .click({ timeout: 10_000 })
      .catch(() => undefined);
    try {
      await expect(page.getByTestId("sprints-panel")).toContainText("ACTIVE", { timeout: 8_000 });
      break;
    } catch {
      // Retry the start click.
    }
  }
  await expect(page.getByTestId("sprints-panel")).toContainText("ACTIVE", { timeout: 20_000 });

  // Create the task, then refine: dates, sprint, self-assignment.
  await fillSettled(page.getByTestId("task-create-input"), "Sprint dated task");
  await page.getByTestId("task-create-button").click();
  await expect(page.getByTestId("task-card-TASK-001")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("task-card-TASK-001").click();
  await expect(page.getByTestId("task-editor")).toBeVisible({ timeout: 20_000 });
  await fillTask(page);
  await fillSettled(page.getByTestId("editor-start-date"), taskStart);
  await fillSettled(page.getByTestId("editor-due-date"), taskDue);
  await selectSettled(page.getByTestId("editor-sprint"), sprintId);
  const selfValue = await page.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>('[data-testid="editor-assignee"]');
    return [...(select?.options ?? [])].find((o) => o.text.includes("Execution User"))?.value ?? "";
  });
  expect(selfValue, "self assignee option").toBeTruthy();
  await selectSettled(page.getByTestId("editor-assignee"), selfValue);
  await page.getByTestId("editor-save").click();
  await expect(page.getByTestId("editor-title")).toHaveValue("Sprint dated task", {
    timeout: 20_000,
  });
  await page.waitForTimeout(1200);

  // My Tasks shows the self-assigned task.
  await page.getByTestId("view-my-tasks").click();
  await expect(page.getByTestId("my-tasks-view")).toContainText("Sprint dated task", {
    timeout: 20_000,
  });

  // Board drag-and-drop moves BACKLOG -> READY -> IN_PROGRESS (lifecycle gate
  // passes: criteria + estimate were filled in the editor).
  await page.getByTestId("view-board").click();
  await expect(page.getByTestId("task-board")).toBeAttached({ timeout: 20_000 });
  await expect
    .poll(
      async () =>
        page.getByTestId("board-column-BACKLOG").getByTestId("task-card-TASK-001").count(),
      { timeout: 20_000 },
    )
    .toBe(1);
  await boardDrag(page, "TASK-001", "READY");
  await expect
    .poll(
      async () => page.getByTestId("board-column-READY").getByTestId("task-card-TASK-001").count(),
      { timeout: 20_000 },
    )
    .toBe(1);
  await boardDrag(page, "TASK-001", "IN_PROGRESS");
  await expect
    .poll(
      async () =>
        page.getByTestId("board-column-IN_PROGRESS").getByTestId("task-card-TASK-001").count(),
      { timeout: 20_000 },
    )
    .toBe(1);

  // Sprint Board shows the same card (task is in the ACTIVE sprint).
  await page.getByTestId("view-sprint-board").click();
  await expect
    .poll(
      async () =>
        page.getByTestId("board-column-IN_PROGRESS").getByTestId("task-card-TASK-001").count(),
      { timeout: 20_000 },
    )
    .toBe(1);

  // Calendar places the task on its due date; Timeline draws its span.
  await page.getByTestId("view-calendar").click();
  await expect(page.getByTestId("calendar-view")).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByTestId(`calendar-day-${taskDue}`).getByTestId("calendar-task-TASK-001"),
  ).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("view-timeline").click();
  await expect(page.getByTestId("timeline-view")).toBeVisible({ timeout: 20_000 });
  // Playwright reports scroll-clipped elements as hidden; assert the bar's
  // rendered width instead (a span bar has width, a marker would not appear here).
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const el = document.querySelector('[data-testid="timeline-bar-TASK-001"]');
          return el ? el.getBoundingClientRect().width : 0;
        }),
      { timeout: 20_000 },
    )
    .toBeGreaterThan(0);

  // Completing the sprint carries the unfinished task back to the backlog.
  for (let attempt = 0; attempt < 4; attempt++) {
    const completeBtn = page.getByTestId(`sprint-complete-${sprintId}`);
    if ((await completeBtn.count()) === 0) break;
    await completeBtn.click({ timeout: 10_000 }).catch(() => undefined);
    try {
      await expect(page.getByTestId("sprints-panel")).toContainText("COMPLETED", {
        timeout: 8_000,
      });
      break;
    } catch {
      // Retry the complete click.
    }
  }
  await expect(page.getByTestId("sprints-panel")).toContainText("COMPLETED", { timeout: 20_000 });
  await page.getByTestId("view-sprint-board").click();
  await expect(page.getByTestId("execution-studio")).toContainText("No active sprint", {
    timeout: 20_000,
  });
});

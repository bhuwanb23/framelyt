import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Stage 3.10.24: SaaS-CRM-MVP end-to-end journey (UI surfaces).
 * Create tasks -> seed Brain requirement -> decompose -> lifecycle ->
 * sprint -> dependency block + advisory -> verify -> CSV export ->
 * outsider denial. The full 14-step arc (incl. statement-change impact
 * approval) is asserted at API level in Subphase 3.10.24; this spec
 * mirrors the same story through the Execution Studio UI.
 */

async function openIde(page: Page): Promise<void> {
  const stamp = Date.now();
  const email = `crm-${stamp}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("CRM Journey User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill(`CRM Workspace ${stamp}`);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(`crm workspace ${stamp}`, "i") }).click();
  await page.getByLabel(/new project name/i).fill("SaaS CRM MVP");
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
    await locator.fill(value, { timeout: 5_000 }).catch(() => undefined);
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
    // Bounded per-attempt timeout: an editor remount must not park the test
    // on Playwright's default (test-length) action timeout.
    await locator.selectOption(value, { timeout: 5_000 }).catch(() => undefined);
    try {
      await expect(locator).toHaveValue(value, { timeout: 5_000 });
      return;
    } catch {
      // Hydration reset the selection; retry.
    }
  }
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
}

async function saveAndExpectStatus(page: Page, status: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.getByTestId("editor-save").click();
    try {
      await expect(page.getByTestId("editor-status")).toHaveValue(status, { timeout: 8_000 });
      return;
    } catch {
      const alert = page.getByRole("alert").first();
      if (await alert.isVisible().catch(() => false)) {
        throw new Error(`save rejected: ${await alert.textContent()}`);
      }
    }
  }
  await expect(page.getByTestId("editor-status")).toHaveValue(status, { timeout: 20_000 });
}

test.setTimeout(900_000);

test("saas-crm-mvp: decompose, sprint, block, verify, export, outsider denied", async ({
  page,
  browser,
}) => {
  await openIde(page);
  await openStudio(page);

  // Create the two anchor tasks (TASK-001 social login, TASK-002 checkout).
  await fillSettled(page.getByTestId("task-create-input"), "Social OAuth button");
  await page.getByTestId("task-create-button").click();
  await expect(page.getByTestId("task-card-TASK-001")).toBeVisible({ timeout: 20_000 });
  await fillSettled(page.getByTestId("task-create-input"), "Checkout summary page");
  await page.getByTestId("task-create-button").click();
  await expect(page.getByTestId("task-card-TASK-002")).toBeVisible({ timeout: 20_000 });

  // Refine TASK-002 up front so its READY gate passes later.
  await page.getByTestId("task-card-TASK-002").click();
  await expect(page.getByTestId("task-editor")).toBeVisible({ timeout: 20_000 });
  await fillSettled(
    page.getByTestId("editor-criteria"),
    "Summary shows order total\nTotals update live",
  );
  await fillSettled(page.getByTestId("editor-estimate"), "2");
  await page.getByTestId("editor-save").click();
  await expect(page.getByTestId("editor-title")).toHaveValue("Checkout summary page", {
    timeout: 20_000,
  });
  await page.waitForTimeout(1500);

  // Refine TASK-001 and move it to IN_PROGRESS.
  await page.getByTestId("task-card-TASK-001").click();
  await expect(page.getByTestId("task-editor")).toBeVisible({ timeout: 20_000 });
  await fillSettled(
    page.getByTestId("editor-criteria"),
    "Social button signs users in\nSession persists",
  );
  await fillSettled(page.getByTestId("editor-estimate"), "4");
  await page.getByTestId("editor-save").click();
  await expect(page.getByTestId("editor-title")).toHaveValue("Social OAuth button", {
    timeout: 20_000,
  });
  await page.waitForTimeout(1500);
  await selectSettled(page.getByTestId("editor-status"), "READY");
  await saveAndExpectStatus(page, "READY");
  await selectSettled(page.getByTestId("editor-status"), "IN_PROGRESS");
  await saveAndExpectStatus(page, "IN_PROGRESS");

  // Seed the approved Brain requirement, then decompose it in the UI.
  const projectId = /projects\/([^/]+)/.exec(page.url())?.[1];
  expect(projectId, "project id in IDE url").toBeTruthy();
  const seedStatus = await page.evaluate(async (pid) => {
    const res = await fetch(`http://localhost:4000/api/v1/projects/${pid}/entities`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "REQUIREMENT",
        title: "Users can sign in with social login via Google OAuth",
        payload: { statement: "Users can sign in with social login via Google OAuth" },
      }),
    });
    return res.status;
  }, projectId!);
  expect(seedStatus).toBe(201);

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
  const requirementValue = await page.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>(
      '[data-testid="capture-requirement-select"]',
    );
    return [...(select?.options ?? [])].find((o) => o.text.includes("social login"))?.value ?? "";
  });
  expect(requirementValue, "seeded requirement option").toBeTruthy();
  await selectSettled(page.getByTestId("capture-requirement-select"), requirementValue);
  await page.getByTestId("decompose-preview-button").click();
  await expect(page.getByTestId("decompose-preview")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("decompose-confirm-button").click();
  await expect
    .poll(
      () => page.evaluate(() => document.querySelectorAll('[data-testid^="task-card-"]').length),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(2);

  // Sprint: create + start, then attach TASK-001 via the editor.
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  await page.getByTestId("sprints-panel").scrollIntoViewIfNeeded();
  await fillSettled(page.getByTestId("sprint-name-input"), "CRM MVP sprint");
  await fillSettled(page.getByTestId("sprint-start-date"), `${ym}-01`);
  await fillSettled(page.getByTestId("sprint-end-date"), `${ym}-28`);
  await fillSettled(page.getByTestId("sprint-capacity-input"), "40");
  await page.getByTestId("sprint-create-button").click();
  await expect(page.getByTestId("sprints-panel")).toContainText("CRM MVP sprint", {
    timeout: 20_000,
  });
  const sprintId = await page.evaluate(
    () =>
      [...document.querySelectorAll('[data-testid^="sprint-start-"]')]
        .find((el) => el.tagName === "BUTTON")
        ?.getAttribute("data-testid")
        ?.replace("sprint-start-", "") ?? "",
  );
  expect(sprintId, "sprint id from start button").toBeTruthy();
  await page.getByTestId(`sprint-start-${sprintId}`).click();
  await expect(page.getByTestId("sprints-panel")).toContainText(/active/i, { timeout: 20_000 });
  await page.getByTestId("task-card-TASK-001").click();
  await expect(page.getByTestId("task-editor")).toBeVisible({ timeout: 20_000 });
  await selectSettled(page.getByTestId("editor-sprint"), sprintId);
  await page.getByTestId("editor-save").click();
  await expect(page.getByTestId("editor-sprint")).toHaveValue(sprintId, { timeout: 20_000 });

  // Dependency: checkout (TASK-002) is blocked by the social task (TASK-001).
  await page.getByTestId("task-card-TASK-002").click();
  await expect(page.getByTestId("task-editor")).toBeVisible({ timeout: 20_000 });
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

  // Block TASK-001; the advisory surfaces on the downstream task.
  await page.getByTestId("task-card-TASK-001").click();
  await expect(page.getByTestId("task-editor")).toBeVisible({ timeout: 20_000 });
  await selectSettled(page.getByTestId("editor-status"), "BLOCKED");
  await saveAndExpectStatus(page, "BLOCKED");
  await page.getByTestId("task-card-TASK-002").click();
  await expect(page.getByTestId("dependencies-panel")).toContainText(/Advisory: blocked by/, {
    timeout: 20_000,
  });

  // Request review on the checkout task, then verify with recorded evidence.
  await selectSettled(page.getByTestId("editor-status"), "READY");
  await saveAndExpectStatus(page, "READY");
  await selectSettled(page.getByTestId("editor-status"), "IN_PROGRESS");
  await saveAndExpectStatus(page, "IN_PROGRESS");
  await selectSettled(page.getByTestId("editor-status"), "IN_REVIEW");
  await saveAndExpectStatus(page, "IN_REVIEW");
  let verified = false;
  for (let attempt = 0; attempt < 3 && !verified; attempt++) {
    await selectSettled(page.getByTestId("verification-result"), "PASSED");
    await fillSettled(page.getByTestId("verification-evidence"), "CI run 4242 green");
    await page
      .getByTestId("verification-record-button")
      .click({ timeout: 10_000 })
      .catch(() => undefined);
    try {
      await expect(page.getByTestId("verification-panel")).toContainText("PASSED", {
        timeout: 8_000,
      });
      verified = true;
    } catch {
      // Editor remount wiped the form; retry the record.
    }
  }
  expect(verified, "verification recorded").toBe(true);

  // Plan B surfaces are present in the studio.
  await expect(page.getByTestId("risks-panel")).toBeAttached();
  await expect(page.getByTestId("notifications-panel")).toBeAttached();
  await expect(page.getByTestId("io-panel")).toBeAttached();

  // Export the backlog as CSV and check identifiers/titles landed in the file.
  await page.getByTestId("io-panel").scrollIntoViewIfNeeded();
  const downloadPromise = page.waitForEvent("download", { timeout: 20_000 });
  await page.getByTestId("export-csv").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("tasks.csv");
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  const csv = Buffer.concat(chunks).toString("utf8");
  expect(csv).toContain("TASK-001");
  expect(csv).toContain("Social OAuth button");

  // Security step: an outsider session cannot read the task (404, no leakage).
  const taskId = await page.evaluate(async (pid) => {
    const res = await fetch(`http://localhost:4000/api/v1/projects/${pid}/tasks`, {
      credentials: "include",
    });
    const tasks = (await res.json()) as { id: string; key: string }[];
    return tasks.find((t) => t.key === "TASK-001")?.id ?? "";
  }, projectId!);
  expect(taskId, "TASK-001 id resolved").toBeTruthy();

  const outsiderContext = await browser.newContext();
  const outsiderPage = await outsiderContext.newPage();
  await outsiderPage.goto("/login");
  const outsiderStatus = await outsiderPage.evaluate(async (tid) => {
    const signup = await fetch("http://localhost:4000/api/v1/auth/sign-up/email", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:4000" },
      body: JSON.stringify({
        name: "CRM Outsider",
        email: `crm-outsider-${Date.now()}@example.com`,
        password: "TestPass123!",
      }),
    });
    if (!signup.ok) return signup.status;
    const res = await fetch(`http://localhost:4000/api/v1/tasks/${tid}`, {
      credentials: "include",
    });
    return res.status;
  }, taskId);
  expect(outsiderStatus).toBe(404);
  await outsiderContext.close();
});

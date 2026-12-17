import { expect, test } from "@playwright/test";

/**
 * 3.2.5: Plan Mode in the panel.
 * Select Plan, send a request: a structured plan appears with steps and
 * fields. Nothing runs and no artifact is created. Edit a step and save.
 * Approve the plan, then run it with Agent. The plan is editable and the
 * project approved state stays unchanged until an explicit human action.
 */
test("plan mode: structured plan, edit, approve, and run with Agent", async ({ page, request }) => {
  const stamp = Date.now();
  const email = `planmode-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Plan Mode User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Plan Mode Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /plan mode workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("StudyLoop");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("StudyLoop").first()).toBeVisible({ timeout: 15_000 });

  const wsMatch = page.url().match(/\/workspace\/([^/]+)/);
  const workspaceId = wsMatch?.[1] ?? "";
  const cookies = await page.context().cookies("http://localhost:4000");
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");

  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible();

  // Use Plan mode in the real panel.
  await panel.getByRole("button", { name: "Plan", exact: true }).click();
  await panel.getByLabel(/chat input/i).fill("Build a product launch strategy");
  await panel.getByRole("button", { name: /^send$/i }).click();

  // Structured plan card: steps with the required fields, status Proposed.
  await expect(panel.getByText(/PLAN/).first()).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText("Proposed")).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/Step step-1:/)).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/Depends on:/).first()).toBeVisible();
  await expect(panel.getByText(/Required tools:/).first()).toBeVisible();
  await expect(panel.getByText(/Expected output:/).first()).toBeVisible();
  await expect(panel.getByText(/Done when:/).first()).toBeVisible();
  await expect(panel.getByText(/Effort:/).first()).toBeVisible();
  await expect(panel.getByText(/uncertainty/i).first()).toBeVisible();

  // Nothing ran: no agent run and no artifact after planning.
  const projectRes = await request.get(
    `http://localhost:4000/api/v1/workspaces/${workspaceId}/projects`,
    { headers: { Cookie: cookieHeader } },
  );
  const projectsBody = await projectRes.json();
  const projects = Array.isArray(projectsBody) ? projectsBody : (projectsBody.projects ?? []);
  const projectId = projects.find((p: { name: string }) => p.name === "StudyLoop")?.id;
  expect(projectId).toBeTruthy();
  const artifactsBefore = await request.get(
    `http://localhost:4000/api/v1/projects/${projectId}/artifacts`,
    { headers: { Cookie: cookieHeader } },
  );
  const artifactsBeforeBody = await artifactsBefore.json();
  const beforeCount = Array.isArray(artifactsBeforeBody)
    ? artifactsBeforeBody.length
    : (artifactsBeforeBody.artifacts?.length ?? 0);
  expect(beforeCount).toBe(0);

  // Edit: change step-1 objective, save. Card shows the edited text, still Proposed.
  await panel.getByRole("button", { name: "Edit plan" }).click();
  await panel.getByLabel(/objective for step-1/i).fill("Edited launch objective");
  await panel.getByRole("button", { name: "Save plan" }).click();
  await expect(panel.getByText(/Step step-1: Edited launch objective/)).toBeVisible({
    timeout: 15_000,
  });
  await expect(panel.getByText("Proposed", { exact: true })).toBeVisible();

  // Approve: status Approved and the Run with Agent action appears.
  await panel.getByRole("button", { name: "Approve plan" }).click();
  await expect(panel.getByText("Approved", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByRole("button", { name: "Run with Agent" })).toBeVisible({
    timeout: 15_000,
  });

  // Still no artifact before the Agent run.
  const artifactsAfterApprove = await request.get(
    `http://localhost:4000/api/v1/projects/${projectId}/artifacts`,
    { headers: { Cookie: cookieHeader } },
  );
  const afterApproveBody = await artifactsAfterApprove.json();
  const afterCount = Array.isArray(afterApproveBody)
    ? afterApproveBody.length
    : (afterApproveBody.artifacts?.length ?? 0);
  expect(afterCount).toBe(0);

  // Run with Agent: the approved plan runs. The draft it creates is DRAFT only.
  await panel.getByRole("button", { name: "Run with Agent" }).click();
  await expect(panel.getByText(/Agent run completed/i)).toBeVisible({ timeout: 30_000 });
  const artifactsAfterRun = await request.get(
    `http://localhost:4000/api/v1/projects/${projectId}/artifacts`,
    { headers: { Cookie: cookieHeader } },
  );
  const afterRunBody = await artifactsAfterRun.json();
  const runArtifacts: { status: string }[] = Array.isArray(afterRunBody)
    ? afterRunBody
    : (afterRunBody.artifacts ?? []);
  expect(runArtifacts.length).toBe(1);
  expect(runArtifacts[0]?.status).toBe("DRAFT");
});

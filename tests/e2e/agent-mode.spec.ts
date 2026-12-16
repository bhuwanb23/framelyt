import { expect, test } from "@playwright/test";

/**
 * 3.2.6: Agent Mode from an approved plan.
 * A Plan turn creates a structured plan. The human approves it, then "Run with
 * Agent" executes the plan with the existing runtime. The plan bubble shows
 * the run id, state, tool history, and the staged draft change. The artifact
 * the run creates is DRAFT only. After a reload, the run result is still on
 * the plan bubble and links to the draft in Overview.
 */
test("agent mode: approved plan runs, shows the run result, and stages a draft", async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const email = `agentmode-${stamp}@example.com`;
  const api = "http://localhost:4000/api/v1";

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Agent Mode User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Agent Mode Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /agent mode workspace/i }).click();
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
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const projectsRes = await request.get(`${api}/workspaces/${workspaceId}/projects`, { headers });
  const projectsBody = await projectsRes.json();
  const projects = Array.isArray(projectsBody) ? projectsBody : (projectsBody.projects ?? []);
  const projectId = projects.find((p: { name: string }) => p.name === "StudyLoop")?.id;
  expect(projectId).toBeTruthy();

  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible();

  // Plan mode: create the plan. Nothing runs yet.
  await panel.getByRole("button", { name: "Plan", exact: true }).click();
  await panel.getByLabel(/chat input/i).fill("Create a PRD from our customer research.");
  await panel.getByRole("button", { name: /^send$/i }).click();
  await expect(panel.getByRole("button", { name: "Approve plan" })).toBeVisible({
    timeout: 20_000,
  });

  const beforeRes = await request.get(`${api}/projects/${projectId}/artifacts`, { headers });
  const beforeBody = await beforeRes.json();
  const before = Array.isArray(beforeBody) ? beforeBody : (beforeBody.artifacts ?? []);
  expect(before.length).toBe(0);

  // Human approves the plan, then runs it with Agent.
  await panel.getByRole("button", { name: "Approve plan" }).click();
  await expect(panel.getByRole("button", { name: "Run with Agent" })).toBeVisible({
    timeout: 15_000,
  });
  await panel.getByRole("button", { name: "Run with Agent" }).click();

  // The plan bubble now shows the run result and the staged change.
  await expect(panel.getByText(/Agent run completed/i)).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByText("Agent run", { exact: true })).toBeVisible();
  await expect(panel.getByText(/authorized tool call/)).toBeVisible();
  await expect(panel.getByRole("button", { name: /Review .* in Overview/ })).toBeVisible();
  await expect(panel.getByText(/A draft change is staged/)).toBeVisible();

  // The run produced one DRAFT artifact. The API saved the run on the plan message.
  const artifactsRes = await request.get(`${api}/projects/${projectId}/artifacts`, { headers });
  const artifactsBody = await artifactsRes.json();
  const artifacts: { id: string; title?: string; status: string }[] = Array.isArray(artifactsBody)
    ? artifactsBody
    : (artifactsBody.artifacts ?? []);
  expect(artifacts.length).toBe(1);
  expect(artifacts[0]?.status).toBe("DRAFT");
  expect(artifacts[0]?.title ?? "").toMatch(/Plan outcome/);

  const conversationsRes = await request.get(`${api}/projects/${projectId}/conversations`, {
    headers,
  });
  const conversations: { id: string }[] = await conversationsRes.json();
  expect(conversations.length).toBeGreaterThan(0);
  const detailRes = await request.get(`${api}/conversations/${conversations[0]?.id}`, { headers });
  const detail = await detailRes.json();
  const planMessage = (detail.messages ?? []).find((message: { runId?: string | null }) =>
    Boolean(message.runId),
  );
  expect(planMessage?.runId).toBeTruthy();

  // Reload: the run result stays on the plan bubble (saved in the message metadata).
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const panelAfter = page.getByLabel(/ai assistant panel/i).first();
  await expect(panelAfter.getByText(/Agent run completed/i)).toBeVisible({ timeout: 20_000 });
  const reviewButton = panelAfter.getByRole("button", { name: /Review .* in Overview/ });
  await expect(reviewButton).toBeVisible();

  // The link opens Overview, where the new draft artifact is listed for human review.
  await reviewButton.click();
  await expect(page.getByText(/Plan outcome/).first()).toBeVisible({ timeout: 15_000 });
});

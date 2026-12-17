import { expect, test } from "@playwright/test";

/**
 * 3.2.11: in-panel approval review.
 * Two agent proposals are staged via the API (change.propose against ACTIVE
 * artifacts). The IDE panel lists them under PENDING APPROVALS with bulk
 * select. Approving the first applies its content; rejecting the second
 * leaves its canonical artifact untouched.
 */
test("approval review: bulk approve applies, bulk reject preserves canonical content", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const email = `approval-${stamp}@example.com`;
  const api = "http://localhost:4000/api/v1";

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Approval User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Approval Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /approval workspace/i }).click();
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

  const call = async (method: string, path: string, body?: unknown) => {
    const res = await request.fetch(`${api}${path}`, {
      method,
      headers: { ...headers, "Content-Type": "application/json" },
      data: body,
    });
    expect(res.ok(), `${method} ${path} -> ${res.status()}`).toBeTruthy();
    return res.json();
  };

  async function makeArtifact(title: string, content: string): Promise<string> {
    const created = await call("POST", `/projects/${projectId}/artifacts`, {
      type: "DOCUMENT",
      title,
      status: "ACTIVE",
      contentFormat: "TEXT",
      content,
    });
    return created.id as string;
  }

  async function propose(artifactId: string, content: string): Promise<void> {
    const run = await call("POST", `/projects/${projectId}/agent-runs`, {
      mode: "AGENT",
      prompt: "Propose an update for human approval",
      steps: [{ tool: "change.propose", input: { artifactId, expectedVersion: 1, content } }],
    });
    expect(run.state).toBe("COMPLETED");
    expect(run.result.steps[0].output.approvalState).toBe("DRAFT");
  }

  const launchId = await makeArtifact("Launch brief", "Old launch wording");
  await propose(launchId, "New launch wording");
  const pricingId = await makeArtifact("Pricing note", "Keep this pricing");
  await propose(pricingId, "Changed pricing");

  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible();

  // Both proposals are listed for bulk review.
  await expect(panel.getByText(/PENDING APPROVALS \(2\)/)).toBeVisible({ timeout: 20_000 });
  const launchBox = panel.getByLabel(/select approval for launch brief/i);
  const pricingBox = panel.getByLabel(/select approval for pricing note/i);
  await expect(launchBox).toBeVisible();
  await expect(pricingBox).toBeVisible();

  // Approve the launch brief change: submits then approves+applies.
  await launchBox.check();
  await panel.getByRole("button", { name: /approve selected/i }).click();
  await expect(panel.getByText(/Approved 1 of 1 selected/)).toBeVisible({ timeout: 20_000 });
  const launchAfter = await call("GET", `/artifacts/${launchId}`);
  expect(launchAfter.content).toBe("New launch wording");

  // Reject the pricing change: canonical content is preserved.
  await pricingBox.check();
  await panel.getByRole("button", { name: /reject selected/i }).click();
  await expect(panel.getByText(/Rejected 1 of 1 selected/)).toBeVisible({ timeout: 20_000 });
  const pricingAfter = await call("GET", `/artifacts/${pricingId}`);
  expect(pricingAfter.content).toBe("Keep this pricing");
});

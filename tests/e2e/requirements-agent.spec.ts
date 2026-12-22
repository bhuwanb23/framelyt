import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave D (3.8.14) — agent operations: ASK searches read-only and
 * cannot create; PLAN proposals never apply; AGENT creates drafts and
 * applies criteria/updates to DRAFT requirements only (fake provider).
 */

async function fillSettled(locator: ReturnType<Page["getByLabel"]>, value: string): Promise<void> {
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

async function fillTyped(locator: ReturnType<Page["getByLabel"]>, value: string): Promise<void> {
  await locator.click({ timeout: 20_000 });
  await locator.press("Control+A");
  await locator.pressSequentially(value, { timeout: 20_000 });
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
}

const API = "http://localhost:4000/api/v1";

test("requirements agent tools: ASK/PLAN/AGENT mode policy", async ({ page, request }) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `req-e-${stamp}@example.com`;
  const wsName = `ReqE WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Req E User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Agent Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Agent Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Requirements", exact: true })
    .click({ timeout: 20_000 });
  const workspace = page.getByLabel(/requirements workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/requirements navigator/i);
  const workbench = workspace.getByLabel(/requirements workbench/i);
  const list = navigator.getByLabel(/requirement list/i);

  async function createViaNavigator(
    title: string,
    description: string,
    expectedKey: string,
  ): Promise<void> {
    await fillTyped(navigator.getByLabel(/requirement title/i), title);
    await fillTyped(navigator.getByLabel(/requirement description/i), description);
    const posted = page.waitForResponse(
      (r) => r.request().method() === "POST" && /\/requirements$/.test(r.url()),
      { timeout: 30_000 },
    );
    await navigator.getByRole("button", { name: /create requirement/i }).click({ timeout: 20_000 });
    const res = await posted;
    expect(res.status()).toBe(201);
    const created = (await res.json()) as { key: string };
    expect(created.key).toBe(expectedKey);
    await expect(list).toContainText(title, { timeout: 15_000 });
    await navigator.getByLabel(/search requirements/i).fill("");
    await expect(list).toContainText("REQ-001", { timeout: 15_000 });
  }

  await createViaNavigator(
    "Patient can book appointments",
    "Patients book a slot and see a confirmation.",
    "REQ-001",
  );

  const agentPanel = workbench.getByLabel(/requirement agent tools/i);
  const toolSelect = agentPanel.getByLabel("Agent tool", { exact: true });
  const modeSelect = agentPanel.getByLabel("Agent mode", { exact: true });
  const resultRegion = agentPanel.getByLabel(/agent tool result/i);
  const runBtn = agentPanel.getByRole("button", { name: /run agent tool/i });

  // ASK search (read-only) finds REQ-001.
  await fillTyped(agentPanel.getByLabel(/search query/i), "book");
  await runBtn.click({ timeout: 20_000 });
  await expect(resultRegion).toContainText("REQ-001", { timeout: 30_000 });
  await expect(resultRegion).toContainText("not applied");

  // ASK create_draft is rejected (403) and surfaced as an alert.
  await toolSelect.selectOption("requirement.create_draft");
  await fillTyped(agentPanel.getByLabel(/draft title/i), "Cancel appointment");
  await fillTyped(
    agentPanel.getByLabel(/draft description/i),
    "Patients cancel a future appointment and see confirmation.",
  );
  await runBtn.click({ timeout: 20_000 });
  await expect(agentPanel.getByRole("alert")).toContainText(/failed/i, { timeout: 15_000 });

  // AGENT create_draft applies and creates REQ-002 as DRAFT.
  await modeSelect.selectOption("AGENT");
  await runBtn.click({ timeout: 20_000 });
  await expect(resultRegion).toContainText("REQ-002", { timeout: 15_000 });
  await expect(resultRegion).toContainText('"lifecycle": "DRAFT"');

  const listRes = await request.get(`${API}/projects/${projectId}/requirements`, { headers });
  const rows = (await listRes.json()) as Array<{ id: string; key: string }>;
  const reqA = rows.find((r) => r.key === "REQ-001")!.id;
  const reqDraft = rows.find((r) => r.key === "REQ-002")!.id;

  // PLAN propose_update returns a proposal; the requirement is untouched.
  await toolSelect.selectOption("requirement.propose_update");
  await agentPanel
    .getByLabel(/tool requirement/i)
    .selectOption({ label: "REQ-002 Cancel appointment" });
  await modeSelect.selectOption("PLAN");
  await fillTyped(agentPanel.getByLabel(/proposed title/i), "Changed by plan");
  await runBtn.click({ timeout: 20_000 });
  await expect(resultRegion).toContainText("proposal/preview (not applied)", {
    timeout: 15_000,
  });
  const afterPlan = await request.get(`${API}/requirements/${reqDraft}`, { headers });
  expect(((await afterPlan.json()) as { title: string }).title).toBe("Cancel appointment");

  // AGENT generate_criteria applies to the DRAFT requirement (fake AI).
  await toolSelect.selectOption("requirement.generate_criteria");
  await modeSelect.selectOption("AGENT");
  await runBtn.click({ timeout: 20_000 });
  await expect(resultRegion).toContainText("criteria", { timeout: 30_000 });
  const afterCrit = await request.get(`${API}/requirements/${reqDraft}`, { headers });
  const critBody = (await afterCrit.json()) as { acceptanceCriteria: unknown[] };
  expect(critBody.acceptanceCriteria.length).toBeGreaterThan(0);

  // Move REQ-001 to SUBMITTED; AGENT updates then become proposals only.
  const aNow = (await (await request.get(`${API}/requirements/${reqA}`, { headers })).json()) as {
    version: number;
  };
  const patchRes = await request.patch(`${API}/requirements/${reqA}`, {
    headers,
    data: { lifecycle: "SUBMITTED", expectedVersion: aNow.version },
  });
  expect(patchRes.status()).toBe(200);

  await toolSelect.selectOption("requirement.propose_update");
  await agentPanel
    .getByLabel(/tool requirement/i)
    .selectOption({ label: "REQ-001 Patient can book appointments" });
  await fillTyped(agentPanel.getByLabel(/proposed title/i), "Renamed by agent");
  await runBtn.click({ timeout: 20_000 });
  await expect(resultRegion).toContainText("proposal/preview (not applied)", {
    timeout: 15_000,
  });
  const aAfter = await request.get(`${API}/requirements/${reqA}`, { headers });
  expect(((await aAfter.json()) as { title: string }).title).toBe("Patient can book appointments");

  // Anonymous tool calls are rejected before any mode logic.
  const anon = await request.post(`${API}/projects/${projectId}/requirements/agent-tools`, {
    data: { tool: "requirement.search", mode: "ASK", input: {} },
  });
  expect(anon.status()).toBe(401);
});

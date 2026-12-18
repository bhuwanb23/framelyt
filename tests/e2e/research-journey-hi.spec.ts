import { expect, test, type Page } from "@playwright/test";

/**
 * 3.5.22 journey — Test H (document generation) + Test I (Product Brain
 * integration), Indian SMB CRM scenario, fixtures only.
 *
 * Create investigation -> source -> claim -> SUPPORTED finding ->
 * generate synthesis report (editable Document Studio artifact, stated
 * limitations) -> bulk-save finding to Product Brain via API ->
 * re-save is a dedupe no-op -> no DECISION entity was created.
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

const API = "http://localhost:4000/api/v1";

test("journey H+I: report document with limitations, brain save dedupes, no decisions", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `journey-hi-${stamp}@example.com`;
  const wsName = `JourneyHI WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await fillSettled(page.getByLabel(/name/i), "Journey User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click();
  await fillSettled(page.getByLabel(/new project name/i), "CRM Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await expect(page.getByText("CRM Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav.getByRole("button", { name: "Research", exact: true }).click();
  const workspace = page.getByLabel(/research workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/research navigator/i);
  const workbench = workspace.getByLabel(/research workbench/i);

  // ---- Investigation + source + claim + finding (Tests A/B/D groundwork) ----
  await fillSettled(navigator.getByLabel(/research title/i), "India SMB CRM opportunities");
  await fillSettled(
    navigator.getByLabel(/research question/i),
    "Investigate CRM opportunities for small service businesses in India. Compare existing tools, identify customer problems, and recommend three product opportunities.",
  );
  await navigator.getByLabel(/research capability/i).selectOption("MARKET");
  await fillSettled(navigator.getByLabel(/geographic scope/i), "India");
  await fillSettled(navigator.getByLabel(/industry scope/i), "CRM for small service businesses");
  await navigator.getByRole("button", { name: /create investigation/i }).click();
  await expect(workbench).toContainText("India SMB CRM opportunities", { timeout: 15_000 });

  await fillSettled(workbench.getByLabel(/source title/i), "CRM pricing page");
  await fillSettled(workbench.getByLabel(/source url/i), "https://example.com/pricing");
  await workbench.getByLabel(/source trust/i).selectOption("PRIMARY");
  await fillSettled(workbench.getByLabel(/source excerpt/i), "Free tier for up to 3 users.");
  await workbench.getByRole("button", { name: /^add source$/i }).click();
  await expect(workbench).toContainText("CRM pricing page · PRIMARY · EXTERNAL_URL", {
    timeout: 15_000,
  });

  await workbench.getByLabel(/claim source/i).selectOption({ label: "CRM pricing page" });
  await fillSettled(workbench.getByLabel(/claim text/i), "Free entry tier exists");
  await fillSettled(workbench.getByLabel(/claim quote/i), "Free tier for up to 3 users.");
  await workbench.getByRole("button", { name: /^add claim$/i }).click();
  await expect(workbench).toContainText("Free entry tier exists", { timeout: 15_000 });

  await fillSettled(
    workbench.getByLabel(/finding statement/i),
    "A free entry tier appears common among the investigated competitors",
  );
  await workbench.getByLabel(/finding status/i).selectOption("SUPPORTED");
  await workbench.getByLabel("Link source CRM pricing page").check();
  await workbench.getByLabel("Link claim Free entry tier exists").check();
  await workbench.getByRole("button", { name: /^add finding$/i }).click();
  await expect(workbench).toContainText("A free entry tier appears common", { timeout: 15_000 });

  // Resolve session + finding ids through the API for the H/I assertions.
  const sessionsRes = await request.get(`${API}/projects/${projectId}/research`, { headers });
  expect(sessionsRes.ok()).toBeTruthy();
  const sessions = (await sessionsRes.json()) as Array<{ id: string; title: string }>;
  const session = sessions.find((s) => s.title === "India SMB CRM opportunities");
  expect(session).toBeTruthy();
  const sessionId = session!.id;

  const findingsRes = await request.get(`${API}/research/${sessionId}/findings`, { headers });
  expect(findingsRes.ok()).toBeTruthy();
  const findings = (await findingsRes.json()) as Array<{ id: string; statement: string }>;
  const finding = findings.find((f) => f.statement.includes("free entry tier"));
  expect(finding).toBeTruthy();

  // ---- Test H: synthesis report is an editable document with limitations ----
  const reportsPanel = workbench.getByLabel(/synthesis reports/i);
  await expect(reportsPanel).toBeVisible({ timeout: 15_000 });
  await reportsPanel.getByRole("button", { name: /generate report/i }).click();
  // Success notice only (the panel's static help text also mentions
  // limitations, so match the "recorded" phrasing of a created report).
  await expect(reportsPanel).toContainText(/limitation\(s\) recorded/i, { timeout: 30_000 });

  const reportsRes = await request.get(`${API}/research/${sessionId}/reports`, { headers });
  expect(reportsRes.ok()).toBeTruthy();
  const reports = (await reportsRes.json()) as Array<{
    title: string;
    artifactId: string | null;
    sections: Array<{ key: string }>;
    limitations: string[];
  }>;
  expect(reports.length).toBeGreaterThan(0);
  const report = reports[0]!;
  expect(report.artifactId).toBeTruthy();
  expect(report.sections.length).toBeGreaterThanOrEqual(5);
  expect(Array.isArray(report.limitations)).toBe(true);

  // ---- Test I: bulk save to Product Brain; dedupe; never a decision ----
  const saveRes = await request.post(`${API}/research/${sessionId}/findings/save-to-brain`, {
    headers,
    data: { findingIds: [finding!.id] },
  });
  expect(saveRes.ok()).toBeTruthy();
  const saveBody = (await saveRes.json()) as {
    saved: Array<{ findingId: string; outcome: string }>;
  };
  expect(saveBody.saved[0]?.outcome).toBe("CREATED");

  const againRes = await request.post(`${API}/research/${sessionId}/findings/save-to-brain`, {
    headers,
    data: { findingIds: [finding!.id] },
  });
  expect(againRes.ok()).toBeTruthy();
  const againBody = (await againRes.json()) as {
    saved: Array<{ findingId: string; outcome: string }>;
  };
  expect(againBody.saved[0]?.outcome).toBe("EXISTING");

  const insightsRes = await request.get(`${API}/projects/${projectId}/entities?type=INSIGHT`, {
    headers,
  });
  expect(insightsRes.ok()).toBeTruthy();
  const insights = (await insightsRes.json()) as Array<{ title: string }>;
  expect(insights.filter((e) => e.title.includes("free entry tier")).length).toBe(1);

  const decisionsRes = await request.get(`${API}/projects/${projectId}/entities?type=DECISION`, {
    headers,
  });
  expect(decisionsRes.ok()).toBeTruthy();
  const decisions = (await decisionsRes.json()) as Array<{ title: string }>;
  expect(decisions.filter((e) => e.title.includes("free entry tier")).length).toBe(0);
});

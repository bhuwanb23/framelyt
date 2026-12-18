import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * 3.5.2 + 3.5.3: Research Workspace end-to-end.
 * Register -> workspace -> project -> IDE -> Research feature nav ->
 * create investigation -> plan -> approve -> queue run -> add source ->
 * filter sources -> add finding with evidence -> save finding to Product
 * Brain (DRAFT) -> verification + critic panels (3.5.14/3.5.15) ->
 * second investigation -> compare -> export JSON ->
 * reload and resume persisted session with its sources and findings.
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

test("research workspace: create, plan, approve, queue, sources, findings, brain, compare, export, resume", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `research-${stamp}@example.com`;
  const wsName = `Research WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await fillSettled(page.getByLabel(/name/i), "Research User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click();
  await fillSettled(page.getByLabel(/new project name/i), "CRM Project");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("CRM Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  // Open the Research feature from the IDE sidebar.
  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav.getByRole("button", { name: "Research", exact: true }).click();
  const workspace = page.getByLabel(/research workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });

  const navigator = workspace.getByLabel(/research navigator/i);
  const workbench = workspace.getByLabel(/research workbench/i);
  const agentPanel = workspace.getByLabel(/research agent/i);
  const activity = workspace.getByLabel(/execution activity/i);

  // ---- Create investigation ----
  await fillSettled(navigator.getByLabel(/research title/i), "India CRM market");
  await fillSettled(
    navigator.getByLabel(/research question/i),
    "Which CRM segments are underserved in India?",
  );
  await navigator.getByLabel(/research capability/i).selectOption("MARKET");
  await fillSettled(navigator.getByLabel(/geographic scope/i), "India");
  await fillSettled(navigator.getByLabel(/industry scope/i), "CRM");
  await navigator.getByRole("button", { name: /create investigation/i }).click();
  await expect(workbench).toContainText("India CRM market", { timeout: 15_000 });
  await expect(workbench).toContainText("Which CRM segments are underserved in India?");
  await expect(workbench.getByText("DRAFT", { exact: true })).toBeVisible();
  await expect(navigator).toContainText("INVESTIGATION SESSIONS (1)");

  // ---- Plan -> approve -> queue run ----
  await workbench.getByRole("button", { name: /generate plan/i }).click();
  await expect(workbench).toContainText(/Plan v1:/, { timeout: 15_000 });
  // 3.5.9: MARKET sessions receive the deterministic market blueprint.
  await expect(workbench).toContainText("Map the market landscape and definitions");
  await expect(workbench).toContainText("Tools: knowledge.search, web.search, web.fetch_page");
  await expect(workbench).toContainText("Size the market (TAM, SAM, SOM) with typed provenance");
  await expect(workbench).toContainText("Geography: India");
  await expect(workbench).toContainText(/Search queries:/);
  await expect(workbench).toContainText(/Coverage:/);
  await expect(workbench).toContainText(/Budget:/);
  await expect(workbench.getByText("PLANNED", { exact: true })).toBeVisible();

  // 3.5.4: edit the plan (stores a new version, stays a proposal).
  await workbench.getByRole("button", { name: /^edit plan$/i }).click();
  await fillSettled(
    workbench.getByLabel(/step 1 objective/i),
    "Collect internal evidence and constraints",
  );
  await workbench.getByRole("button", { name: /^save plan$/i }).click();
  await expect(workbench).toContainText(/Plan v2:/, { timeout: 15_000 });
  await expect(workbench).toContainText("Collect internal evidence and constraints");
  await expect(workbench.getByText("PLANNED", { exact: true })).toBeVisible();

  await workbench.getByRole("button", { name: /approve plan/i }).click();
  await expect(workbench.getByText("APPROVED", { exact: true })).toBeVisible({ timeout: 15_000 });
  await workbench.getByRole("button", { name: /queue run/i }).click();
  await expect(workspace).toContainText(/Run queued/i, { timeout: 15_000 });
  await expect(activity).toContainText(/RUN|QUEUED/i);
  await expect(activity).toContainText(/30 sources/);
  // 3.5.5: connector status is shown (configured truth, no credentials).
  const connectors = activity.getByLabel(/research connectors/i);
  await expect(connectors).toContainText("Web search", { timeout: 15_000 });
  await expect(connectors).toContainText(/not configured/i);

  // 3.5.8: runtime execution. No search provider is configured in the test
  // environment, so the run must stop cleanly as TOOLS_UNAVAILABLE with a
  // durable SEARCH step — never a hang or fabricated evidence.
  await activity.getByRole("button", { name: /run to completion/i }).click();
  await expect(activity).toContainText("COMPLETED", { timeout: 15_000 });
  await expect(activity).toContainText(/Stopped: TOOLS UNAVAILABLE/i);
  await activity.getByRole("button", { name: /^steps$/i }).click();
  await expect(activity).toContainText(/SEARCH · FAILED/i, { timeout: 15_000 });

  // ---- Sources + filter ----
  await fillSettled(workbench.getByLabel(/source title/i), "CRM pricing page");
  await fillSettled(workbench.getByLabel(/source url/i), "https://example.com/pricing");
  await workbench.getByLabel(/source trust/i).selectOption("PRIMARY");
  await fillSettled(workbench.getByLabel(/source excerpt/i), "Free tier for up to 3 users.");
  await workbench.getByRole("button", { name: /^add source$/i }).click();
  await expect(workbench).toContainText("CRM pricing page · PRIMARY · EXTERNAL_URL", {
    timeout: 15_000,
  });

  await workbench.getByLabel(/source trust/i).selectOption("UNVERIFIED");
  await workbench.getByLabel(/source kind/i).selectOption("UPLOAD");
  await fillSettled(workbench.getByLabel(/source title/i), "Second interview note");
  await workbench.getByRole("button", { name: /^add source$/i }).click();
  await expect(workbench).toContainText("Second interview note · UNVERIFIED · UPLOAD", {
    timeout: 15_000,
  });

  await fillSettled(workbench.getByLabel(/filter sources/i), "pricing");
  await expect(workbench).toContainText("CRM pricing page");
  await expect(workbench.getByText("Second interview note · UNVERIFIED · UPLOAD")).toHaveCount(0);
  await fillSettled(workbench.getByLabel(/filter sources/i), "");
  await expect(workbench).toContainText("Second interview note · UNVERIFIED · UPLOAD");
  // 3.5.6: manual capture shows extraction status and indexed chunks; source
  // content is inspectable.
  await expect(workbench).toContainText("Extraction: MANUAL");
  await expect(workbench).toContainText(/indexed \d+ chunks/);
  await workbench.getByRole("button", { name: /inspect source CRM pricing page/i }).click();
  await expect(workbench.getByLabel(/source content CRM pricing page/i)).toContainText(
    "Free tier for up to 3 users.",
  );

  // ---- 3.5.7 Evidence repository: claims, extraction, review, history ----
  await workbench.getByLabel(/claim source/i).selectOption({ label: "CRM pricing page" });
  await fillSettled(workbench.getByLabel(/claim text/i), "Free entry tier exists");
  await fillSettled(workbench.getByLabel(/claim quote/i), "Free tier for up to 3 users.");
  await workbench.getByRole("button", { name: /^add claim$/i }).click();
  await expect(workbench).toContainText("Free entry tier exists", { timeout: 15_000 });
  await expect(workbench).toContainText("User · Free entry tier exists");

  await workbench.getByRole("button", { name: /extract claims from CRM pricing page/i }).click();
  await expect(workbench).toContainText("AI extracted · Free tier for up to 3 users.", {
    timeout: 15_000,
  });

  await workbench.getByLabel("Claim status Free entry tier exists").selectOption("SUPPORTED");
  await fillSettled(
    workbench.getByLabel("Review note Free entry tier exists"),
    "Checked pricing page",
  );
  await workbench.getByRole("button", { name: "Review claim Free entry tier exists" }).click();
  await expect(workspace).toContainText("Claim reviewed: SUPPORTED.", { timeout: 15_000 });
  await workbench.getByRole("button", { name: "Claim history Free entry tier exists" }).click();
  await expect(workbench).toContainText("Checked pricing page", { timeout: 15_000 });

  // 3.5.9: market analysis synthesizes typed sizing from grounded claims.
  // TAM is PUBLISHED with a claim citation, SAM is CALCULATED and recomputed
  // server-side (10000 × 120), SOM stays UNSUPPORTED with no invented number.
  await workbench.getByRole("button", { name: /generate market analysis/i }).click();
  const market = workbench.getByLabel(/market analysis/i);
  await expect(market).toContainText("TAM", { timeout: 15_000 });
  await expect(market).toContainText("PUBLISHED");
  await expect(market).toContainText(/1,?200,?000/);
  await expect(market).toContainText("UNSUPPORTED");

  // 3.5.14: deterministic verification re-checks the two grounded claims
  // (manual + extracted) against their cited source — both verify clean.
  await workbench.getByRole("button", { name: /run verification/i }).click();
  const verification = workbench.getByLabel(/verification/i);
  await expect(verification).toContainText("Checked 2 claim(s)", { timeout: 15_000 });
  await expect(verification).toContainText("Verified 2");

  // 3.5.15: the critic challenges this thin MARKET evidence — small sample
  // and no competitor snapshot — instead of approving it.
  await workbench.getByRole("button", { name: /run critic/i }).click();
  const critic = workbench.getByLabel(/critic challenges/i);
  await expect(critic).toContainText("SELECTION_BIAS", { timeout: 15_000 });
  await expect(critic).toContainText("MISSING_COMPETITOR");
  await expect(critic).toContainText(/challenge\(s\) found/);

  // Compare two captured sources side by side (3.5.7).
  await workbench.getByLabel("Compare source CRM pricing page").check();
  await workbench.getByLabel("Compare source Second interview note").check();
  await workbench.getByRole("button", { name: /compare selected sources/i }).click();
  const comparison = workbench.getByLabel(/source comparison/i);
  await expect(comparison).toContainText("CRM pricing page", { timeout: 15_000 });
  await expect(comparison).toContainText("Second interview note");
  await workbench.getByRole("button", { name: /close comparison/i }).click();

  // ---- Finding with evidence + save to Product Brain ----
  await fillSettled(
    workbench.getByLabel(/finding statement/i),
    "A free entry tier appears common among the investigated competitors",
  );
  await workbench.getByLabel(/finding status/i).selectOption("SUPPORTED");
  await workbench.getByLabel("Link source CRM pricing page").check();
  // 3.5.7: link a specific claim; the finding navigates to its claim quote.
  await workbench.getByLabel("Link claim Free entry tier exists").check();
  await workbench.getByRole("button", { name: /^add finding$/i }).click();
  await expect(workbench).toContainText("A free entry tier appears common", { timeout: 15_000 });
  await expect(workbench).toContainText("Evidence: CRM pricing page");
  await expect(workbench).toContainText(
    "Claim evidence: “Free tier for up to 3 users.” — CRM pricing page",
  );

  await workbench.getByRole("button", { name: /save to product brain/i }).click();
  await expect(workbench).toContainText("Saved to Product Brain (DRAFT)", { timeout: 15_000 });

  // API check: the DRAFT insight exists in the project with its evidence summary.
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const entitiesRes = await request.get(
    `http://localhost:4000/api/v1/projects/${projectId}/entities?type=INSIGHT`,
    { headers },
  );
  expect(entitiesRes.ok()).toBeTruthy();
  const entities = (await entitiesRes.json()) as Array<{
    title: string;
    status: string;
    payload: { evidenceSummary?: string };
  }>;
  const insight = entities.find((e) => e.title.includes("free entry tier"));
  expect(insight).toBeTruthy();
  expect(insight!.status).toBe("DRAFT");
  expect(insight!.payload.evidenceSummary).toContain("CRM pricing page");

  // ---- Second investigation for compare + multiple research tabs ----
  await fillSettled(navigator.getByLabel(/research title/i), "Competitor pricing");
  await fillSettled(navigator.getByLabel(/research question/i), "Compare competitor pricing pages");
  await navigator.getByLabel(/research capability/i).selectOption("COMPETITOR");
  await navigator.getByRole("button", { name: /create investigation/i }).click();
  await expect(workbench).toContainText("Competitor pricing", { timeout: 15_000 });
  await expect(workbench).toContainText("Compare competitor pricing pages");

  // 3.5.10: competitor engine on this COMPETITOR investigation. Add a source,
  // extract grounded claims, generate profiles: the evidenced capability is
  // VERIFIED with its quote; the unevidenced one stays UNVERIFIED (present,
  // never rewritten as absent); pricing carries its retrieval stamp.
  await workbench.getByLabel(/source kind/i).selectOption("EXTERNAL_URL");
  await workbench.getByLabel(/source trust/i).selectOption("PRIMARY");
  await fillSettled(workbench.getByLabel(/source title/i), "Rival pricing page");
  await fillSettled(workbench.getByLabel(/source url/i), "https://rival.example/pricing");
  await fillSettled(
    workbench.getByLabel(/source excerpt/i),
    "Paid pricing starts at twenty four dollars per user each month. A rival offers a free plan for teams of up to five people.",
  );
  await workbench.getByRole("button", { name: /^add source$/i }).click();
  await expect(workbench).toContainText("Rival pricing page", { timeout: 15_000 });
  await workbench.getByRole("button", { name: /extract claims from Rival pricing page/i }).click();
  await expect(workbench).toContainText(/AI extracted/, { timeout: 15_000 });
  await workbench.getByRole("button", { name: /generate competitor analysis/i }).click();
  const competitor = workbench.getByLabel(/competitor analysis/i);
  await expect(competitor).toContainText("Rival", { timeout: 15_000 });
  await expect(competitor).toContainText("VERIFIED");
  await expect(competitor).toContainText("Single sign-on");
  await expect(competitor).toContainText("UNVERIFIED");
  await expect(competitor).toContainText("Entry plan");

  // Both investigations stay open as research tabs.
  const tablist = page.getByRole("tablist", { name: /open tabs/i });
  await expect(tablist.getByRole("tab", { name: "India CRM market" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(tablist.getByRole("tab", { name: "Competitor pricing" })).toBeVisible();

  // ---- Compare investigations ----
  await workspace.getByRole("button", { name: /compare investigations/i }).click();
  const compare = workspace.getByLabel(/compare investigations/i);
  await expect(compare).toBeVisible();
  await compare.getByLabel(/compare session a/i).selectOption({ label: "India CRM market" });
  await compare.getByLabel(/compare session b/i).selectOption({ label: "Competitor pricing" });
  await compare.getByRole("button", { name: /^compare$/i }).click();
  const columnA = compare.locator('[data-compare-column="0"]');
  const columnB = compare.locator('[data-compare-column="1"]');
  await expect(columnA).toContainText("India CRM market", { timeout: 15_000 });
  await expect(columnA).toContainText("Sources: 2");
  await expect(columnA).toContainText("Findings: 1");
  await expect(columnB).toContainText("Competitor pricing");
  await expect(columnB).toContainText("Sources: 1"); // 3.5.10 segment added one source
  await workspace.getByRole("button", { name: /close compare/i }).click();

  // ---- Export JSON results ----
  const downloadPromise = page.waitForEvent("download", { timeout: 20_000 });
  await workbench.getByRole("button", { name: /export results/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.json$/);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  const exported = JSON.parse(readFileSync(filePath!, "utf-8")) as {
    session: { title: string };
    sources: unknown[];
    findings: unknown[];
  };
  expect(exported.session.title).toBe("Competitor pricing");
  expect(Array.isArray(exported.sources)).toBe(true);

  // ---- Reload and resume: persisted session, sources, and findings ----
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  // Restored research tab keeps the last active investigation.
  await expect(page.getByLabel(/research workspace/i)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/research workbench/i)).toContainText("Competitor pricing");
  const restoredNavigator = page.getByLabel(/research navigator/i);
  await expect(restoredNavigator).toContainText("India CRM market", { timeout: 15_000 });
  await expect(restoredNavigator).toContainText("INVESTIGATION SESSIONS (2)");

  // Switch to the first investigation tab and confirm evidence survived the reload.
  await tablist.getByRole("tab", { name: "India CRM market" }).click();
  const restoredWorkbench = page.getByLabel(/research workbench/i);
  await expect(restoredWorkbench).toContainText("India CRM market", { timeout: 20_000 });
  await expect(restoredWorkbench).toContainText("CRM pricing page · PRIMARY · EXTERNAL_URL", {
    timeout: 15_000,
  });
  await expect(restoredWorkbench).toContainText("A free entry tier appears common");
  await expect(restoredWorkbench).toContainText("Saved to Product Brain (DRAFT)");
  await expect(page.getByLabel(/research agent/i)).toContainText(/Sources 2\//);
});

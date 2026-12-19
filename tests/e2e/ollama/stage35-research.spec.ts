import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.5 Research Studio on the real local model (Ollama / MiMo).
 * Opt-in suite: run with OLLAMA_E2E=1 (playwright.config.ts boots the API
 * against openai-compatible -> localhost Ollama and pins workers to 1).
 *
 * Covers the plan's 3.5 mapping: AI planning (structured plan generation on
 * MiMo), deterministic source ingestion, AI claim extraction, typed market
 * analysis synthesis, deterministic synthesis report, Product Brain save,
 * verification + critic, and outsider/anonymous authz on research surfaces.
 * Assertions are semantic (structure/counts/visibility), never model prose.
 */

const API = "http://localhost:4000/api/v1";
const MODEL = "mimo-v2.6:9b";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const res = await fetch("http://localhost:11434/api/tags").catch(() => null);
  expect(res?.ok, "Ollama must be running on localhost:11434").toBeTruthy();
  const body = (await res!.json()) as { models?: Array<{ name: string }> };
  expect(
    body.models?.some((m) => m.name === MODEL),
    `${MODEL} must be pulled (ollama pull ${MODEL})`,
  ).toBeTruthy();
});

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

interface IdeSetup {
  projectId: string;
  workspace: ReturnType<Page["getByLabel"]>;
  navigator: ReturnType<Page["getByLabel"]>;
  workbench: ReturnType<Page["getByLabel"]>;
  activity: ReturnType<Page["getByLabel"]>;
}

async function setupResearch(page: Page, stampLabel: string): Promise<IdeSetup> {
  const stamp = Date.now();
  const email = `ollama-r35-${stampLabel}-${stamp}@example.com`;
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await fillSettled(page.getByLabel(/name/i), "Research Ollama User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
  await fillSettled(page.getByLabel(/new workspace name/i), `R35 WS ${stamp}`);
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: new RegExp(`R35 WS ${stamp}`, "i") }).click();
  await fillSettled(page.getByLabel(/new project name/i), "CRM Project");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
      { timeout: 60_000 },
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("CRM Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav.getByRole("button", { name: "Research", exact: true }).click();
  const workspace = page.getByLabel(/research workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  return {
    projectId,
    workspace,
    navigator: workspace.getByLabel(/research navigator/i),
    workbench: workspace.getByLabel(/research workbench/i),
    activity: workspace.getByLabel(/execution activity/i),
  };
}

async function apiHeaders(page: Page): Promise<Record<string, string>> {
  const cookies = await page.context().cookies("http://localhost:4000");
  return { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
}

/** Create a MARKET investigation and generate its AI plan on MiMo. */
async function createSessionAndPlan(s: IdeSetup, title: string): Promise<void> {
  const { navigator, workbench } = s;
  await fillSettled(navigator.getByLabel(/research title/i), title);
  await fillSettled(
    navigator.getByLabel(/research question/i),
    "Which CRM segments are underserved in India?",
  );
  await navigator.getByLabel(/research capability/i).selectOption("MARKET");
  await fillSettled(navigator.getByLabel(/geographic scope/i), "India");
  await fillSettled(navigator.getByLabel(/industry scope/i), "CRM");
  await navigator.getByRole("button", { name: /create investigation/i }).click();
  await expect(workbench).toContainText(title, { timeout: 15_000 });
  await expect(workbench.getByText("DRAFT", { exact: true })).toBeVisible();

  // AI planning: MiMo structured generation + bounded repair rounds.
  // Worst case is minutes on a 9B local model; size from that, not hope.
  await workbench.getByRole("button", { name: /generate plan/i }).click();
  await expect(workbench).toContainText(/Plan v1:/, { timeout: 900_000 });
  // MARKET blueprint steps are deterministic server-side replacements.
  await expect(workbench).toContainText("Map the market landscape and definitions");
  await expect(workbench).toContainText(/Search queries:/);
  await expect(workbench).toContainText(/Coverage:/);
  await expect(workbench.getByText("PLANNED", { exact: true })).toBeVisible();
}

test("3.5 main journey: plan, run stop, source, AI extraction, market analysis, report, brain save", async ({
  page,
  request,
}) => {
  test.setTimeout(1_800_000);
  const s = await setupResearch(page, "main");
  const { workbench, activity } = s;

  await createSessionAndPlan(s, "India CRM market");

  // ---- Approve -> queue -> run to completion (clean TOOLS UNAVAILABLE) ----
  await workbench.getByRole("button", { name: /approve plan/i }).click();
  await expect(workbench.getByText("APPROVED", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await workbench.getByRole("button", { name: /queue run/i }).click();
  await expect(s.workspace).toContainText(/Run queued/i, { timeout: 15_000 });
  await activity.getByRole("button", { name: /run to completion/i }).click();
  await expect(activity).toContainText("COMPLETED", { timeout: 120_000 });
  await expect(activity).toContainText(/Stopped: TOOLS UNAVAILABLE/i);

  // ---- Deterministic source ingestion ----
  await fillSettled(workbench.getByLabel(/source title/i), "CRM pricing page");
  await fillSettled(workbench.getByLabel(/source url/i), "https://example.com/pricing");
  await workbench.getByLabel(/source trust/i).selectOption("PRIMARY");
  await fillSettled(workbench.getByLabel(/source excerpt/i), "Free tier for up to 3 users.");
  await workbench.getByRole("button", { name: /^add source$/i }).click();
  await expect(workbench).toContainText("CRM pricing page · PRIMARY · EXTERNAL_URL", {
    timeout: 15_000,
  });
  await expect(workbench).toContainText("Extraction: MANUAL");

  // ---- AI claim extraction on MiMo (quotes must ground in source text) ----
  await workbench.getByRole("button", { name: /extract claims from CRM pricing page/i }).click();
  // Semantic: an AI-extracted claim exists and its quote grounds in the source.
  // (The fake provider echoes the quote as claim text; MiMo paraphrases the
  // claim and keeps the verbatim quote — assert structure, not prose.)
  await expect(workbench).toContainText(/AI extracted ·/, { timeout: 300_000 });
  await expect(workbench).toContainText(/Free tier for up to 3 users\./);

  // ---- Manual grounded claim (feeds market analysis) ----
  await workbench.getByLabel(/claim source/i).selectOption({ label: "CRM pricing page" });
  await fillSettled(workbench.getByLabel(/claim text/i), "Free entry tier exists");
  await fillSettled(workbench.getByLabel(/claim quote/i), "Free tier for up to 3 users.");
  await workbench.getByRole("button", { name: /^add claim$/i }).click();
  await expect(workbench).toContainText("Free entry tier exists", { timeout: 15_000 });

  // ---- Typed market-analysis synthesis (structured output, server-typed) ----
  await workbench.getByRole("button", { name: /generate market analysis/i }).click();
  const market = workbench.getByLabel(/market analysis/i);
  await expect(market).toContainText("TAM", { timeout: 300_000 });
  await expect(market).toContainText(/PUBLISHED|CALCULATED|ASSUMPTION|UNSUPPORTED/);

  // ---- Finding with claim evidence -> Product Brain DRAFT ----
  await fillSettled(
    workbench.getByLabel(/finding statement/i),
    "A free entry tier appears common among the investigated competitors",
  );
  await workbench.getByLabel(/finding status/i).selectOption("SUPPORTED");
  await workbench.getByLabel("Link source CRM pricing page").click();
  await workbench.getByLabel("Link claim Free entry tier exists").click();
  await workbench.getByRole("button", { name: /^add finding$/i }).click();
  await expect(workbench).toContainText("A free entry tier appears common", {
    timeout: 15_000,
  });
  await expect(workbench).toContainText("Evidence: CRM pricing page");

  await workbench.getByRole("button", { name: /save to product brain/i }).click();
  await expect(workbench).toContainText("Saved to Product Brain (DRAFT)", {
    timeout: 15_000,
  });

  const headers = await apiHeaders(page);
  const entitiesRes = await request.get(`${API}/projects/${s.projectId}/entities?type=INSIGHT`, {
    headers,
  });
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

  // ---- Deterministic synthesis report (sections + limitations recorded) ----
  const sessionsRes = await request.get(`${API}/projects/${s.projectId}/research`, {
    headers,
  });
  expect(sessionsRes.ok()).toBeTruthy();
  const sessions = (await sessionsRes.json()) as Array<{ id: string; title: string }>;
  const session = sessions.find((x) => x.title === "India CRM market");
  expect(session).toBeTruthy();

  const reportsPanel = workbench.getByLabel(/synthesis reports/i);
  await expect(reportsPanel).toBeVisible({ timeout: 15_000 });
  await reportsPanel.getByRole("button", { name: /generate report/i }).click();
  await expect(reportsPanel).toContainText(/limitation\(s\) recorded/i, {
    timeout: 120_000,
  });

  const reportsRes = await request.get(`${API}/research/${session!.id}/reports`, {
    headers,
  });
  expect(reportsRes.ok()).toBeTruthy();
  const reports = (await reportsRes.json()) as Array<{
    artifactId: string | null;
    sections: Array<{ key: string }>;
    limitations: string[];
  }>;
  expect(reports.length).toBeGreaterThan(0);
  expect(reports[0]!.artifactId).toBeTruthy();
  expect(reports[0]!.sections.length).toBeGreaterThanOrEqual(5);
  expect(Array.isArray(reports[0]!.limitations)).toBe(true);
});

test("3.5 verification + critic on MiMo evidence, and research authz", async ({
  page,
  request,
}) => {
  test.setTimeout(1_500_000);
  const s = await setupResearch(page, "critic");
  const { workbench } = s;

  await createSessionAndPlan(s, "Critic probe market");

  await fillSettled(workbench.getByLabel(/source title/i), "Small pricing note");
  await fillSettled(workbench.getByLabel(/source url/i), "https://example.com/small");
  await workbench.getByLabel(/source trust/i).selectOption("PRIMARY");
  await fillSettled(workbench.getByLabel(/source excerpt/i), "Free tier for up to 3 users.");
  await workbench.getByRole("button", { name: /^add source$/i }).click();
  await expect(workbench).toContainText("Small pricing note · PRIMARY · EXTERNAL_URL", {
    timeout: 15_000,
  });

  await workbench.getByLabel(/claim source/i).selectOption({ label: "Small pricing note" });
  await fillSettled(workbench.getByLabel(/claim text/i), "Free entry tier exists");
  await fillSettled(workbench.getByLabel(/claim quote/i), "Free tier for up to 3 users.");
  await workbench.getByRole("button", { name: /^add claim$/i }).click();
  await expect(workbench).toContainText("Free entry tier exists", { timeout: 15_000 });

  // ---- Deterministic verification re-checks the grounded claim ----
  await workbench.getByRole("button", { name: /run verification/i }).click();
  const verification = workbench.getByLabel(/verification/i);
  await expect(verification).toContainText("Checked 1 claim(s)", { timeout: 120_000 });
  await expect(verification).toContainText("Verified 1");

  // ---- Critic: deterministic challenges merge with MiMo gateway output ----
  await workbench.getByRole("button", { name: /run critic/i }).click();
  const critic = workbench.getByLabel(/critic challenges/i);
  await expect(critic).toContainText(/challenge\(s\) found/, { timeout: 300_000 });
  await expect(critic).toContainText(/SELECTION_BIAS|MISSING_COMPETITOR|OVERGENERALIZATION/);

  // ---- Authz: anonymous 401, outsider 404 (no session leakage) ----
  const anon = await request.get(`${API}/projects/${s.projectId}/research`);
  expect(anon.status()).toBe(401);

  const outsiderStamp = Date.now();
  const signUp = await request.post(`${API}/auth/sign-up/email`, {
    data: {
      name: "Outsider",
      email: `ollama-r35-outsider-${outsiderStamp}@example.com`,
      password: "TestPass123!",
    },
    headers: { Origin: "http://localhost:3000" },
  });
  expect(signUp.ok()).toBeTruthy();
  const rawCookie = signUp.headers()["set-cookie"] ?? "";
  const outsiderCookie = rawCookie
    .split(",")
    .map((part) => part.trim().split(";")[0])
    .filter(Boolean)
    .join("; ");
  const outsiderList = await request.get(`${API}/projects/${s.projectId}/research`, {
    headers: { Cookie: outsiderCookie },
  });
  expect(outsiderList.status()).toBe(404);
});

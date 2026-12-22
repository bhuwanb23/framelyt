import { expect, test, type Page } from "@playwright/test";

/**
 * 3.5.22 journey — Test K (security): unauthorized access contained.
 *
 * Owner creates a session. A second, unrelated user (outsider) must get
 * 404 on every research surface of that session — detail, reports,
 * monitors, branches — reads AND writes, with no data in the body.
 * No cross-workspace leakage: the outsider's own workspace cannot see
 * the owner's project either (project-scoped research list is empty).
 * Viewer-403 and prompt-injection containment are proven at service
 * level in `security-hardening.test.ts` (3.5.21).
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

async function registerAndOpenResearch(page: Page, email: string, wsName: string): Promise<string> {
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await fillSettled(page.getByLabel(/name/i), "Journey K User");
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
  return /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
}

test("journey K: outsider gets 404 on every research surface, no leakage", async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();

  // ---- Owner: create a session ----
  const ownerProjectId = await registerAndOpenResearch(
    page,
    `journey-k-owner-${stamp}@example.com`,
    `JourneyK Owner WS ${stamp}`,
  );
  expect(ownerProjectId).toBeTruthy();
  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav.getByRole("button", { name: "Research", exact: true }).click();
  const workspace = page.getByLabel(/research workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/research navigator/i);
  await fillSettled(navigator.getByLabel(/research title/i), "Secret CRM investigation");
  await fillSettled(
    navigator.getByLabel(/research question/i),
    "Which CRM segments are underserved in India?",
  );
  await navigator.getByRole("button", { name: /create investigation/i }).click();
  await expect(workspace).toContainText("Secret CRM investigation", { timeout: 15_000 });

  const ownerCookies = await page.context().cookies("http://localhost:4000");
  const ownerHeaders = {
    Cookie: ownerCookies.map((c) => `${c.name}=${c.value}`).join("; "),
  };
  const sessionsRes = await request.get(`${API}/projects/${ownerProjectId}/research`, {
    headers: ownerHeaders,
  });
  expect(sessionsRes.ok()).toBeTruthy();
  const sessions = (await sessionsRes.json()) as Array<{ id: string; title: string }>;
  const sessionId = sessions.find((s) => s.title === "Secret CRM investigation")!.id;
  expect(sessionId).toBeTruthy();

  // ---- Outsider: register a second account in its own workspace ----
  const outsiderContext = await browser.newContext();
  const outsiderPage = await outsiderContext.newPage();
  const outsiderProjectId = await registerAndOpenResearch(
    outsiderPage,
    `journey-k-outsider-${stamp}@example.com`,
    `JourneyK Outsider WS ${stamp}`,
  );
  const outsiderCookies = await outsiderContext.cookies("http://localhost:4000");
  const outsiderHeaders = {
    Cookie: outsiderCookies.map((c) => `${c.name}=${c.value}`).join("; "),
  };

  // 404 everywhere on the owner's session (reads and writes alike).
  const probes: Array<[string, string]> = [
    ["GET", `${API}/research/${sessionId}`],
    ["GET", `${API}/research/${sessionId}/reports`],
    ["GET", `${API}/research/${sessionId}/monitors`],
    ["GET", `${API}/research/${sessionId}/branches`],
    ["POST", `${API}/research/${sessionId}/reports`],
    ["POST", `${API}/research/${sessionId}/branches`],
    ["POST", `${API}/research/${sessionId}/findings/save-to-brain`],
  ];
  for (const [method, url] of probes) {
    const res =
      method === "GET"
        ? await request.get(url, { headers: outsiderHeaders })
        : await request.post(url, {
            headers: outsiderHeaders,
            // Valid-shape bodies so the request reaches the service authz
            // check (404) instead of dying at schema validation (400).
            data: url.includes("/reports")
              ? { type: "EXECUTIVE_SUMMARY" }
              : url.includes("save-to-brain")
                ? { findingIds: ["finding-does-not-exist"] }
                : {},
          });
    expect(res.status(), `${method} ${url}`).toBe(404);
    const body = await res.text();
    expect(body).not.toContain("Secret CRM investigation");
  }

  // The owner's project itself is invisible to the outsider (foreign
  // project id -> 404; own project -> only own sessions).
  const foreignList = await request.get(`${API}/projects/${ownerProjectId}/research`, {
    headers: outsiderHeaders,
  });
  expect(foreignList.status()).toBe(404);

  const ownList = await request.get(`${API}/projects/${outsiderProjectId}/research`, {
    headers: outsiderHeaders,
  });
  expect(ownList.ok()).toBeTruthy();
  const ownSessions = (await ownList.json()) as Array<{ title: string }>;
  expect(ownSessions.filter((s) => s.title === "Secret CRM investigation")).toHaveLength(0);

  await outsiderContext.close();
});

import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.6 (Wave F) — AI decision analysis: explain endpoint
 * grounded in the recorded context; the not-recorded case is
 * explicit (rationaleRecorded=false, rationaleSummary=null, UI
 * notice) and never invented. Fake provider (deterministic
 * DECISION_EXPLAIN_JSON_REQUEST branch); MiMo probe passed 11/11.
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
type Hdrs = { Cookie: string };

async function signupViaApi(name: string, email: string): Promise<Hdrs> {
  const ctx = await pwRequest.newContext();
  try {
    const res = await ctx.post(`${API}/auth/sign-up/email`, {
      data: { name, email, password: "TestPass123!" },
    });
    expect([200, 201], `signup ${email}`).toContain(res.status());
    const setCookie = res.headers()["set-cookie"] ?? "";
    const Cookie = setCookie
      .split(/,(?=\s*[^;]+?=)/)
      .map((c) => c.split(";")[0]!.trim())
      .filter(Boolean)
      .join("; ");
    expect(Cookie).toBeTruthy();
    return { Cookie };
  } finally {
    await ctx.dispose();
  }
}

interface ExplainResult {
  rationaleRecorded: boolean;
  rationaleSummary: string | null;
  summary: string;
}

test("decision analysis: explain recorded + explicit not-recorded case", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-f-${stamp}@example.com`;
  const wsName = `DecF WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision F User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Analysis Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Analysis Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const outsider = await signupViaApi("Decision F Outsider", `dec-f-out-${stamp}@example.com`);

  // Decision WITH recorded rationale.
  const withRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Postpone WhatsApp integration",
      question: "Should WhatsApp ship in the MVP?",
      choice: "Postpone WhatsApp to Phase 2",
      rationale: "Template approval and per-message costs are unmeasured; email ships first.",
      assumptions: ["Email latency is tolerable"],
    },
  });
  expect(withRes.status()).toBe(201);
  const withId = ((await withRes.json()) as { id: string }).id;

  // Decision WITHOUT recorded rationale.
  const withoutRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: { title: "Vendor pick", question: "Which SMS vendor?", choice: "Vendor A" },
  });
  expect(withoutRes.status()).toBe(201);
  const withoutId = ((await withoutRes.json()) as { id: string }).id;

  // API: recorded case.
  const ex1 = await request.post(`${API}/decisions/${withId}/explain`, {
    headers: owner,
    data: {},
  });
  expect(ex1.status()).toBe(201);
  const a1 = (await ex1.json()) as ExplainResult;
  expect(a1.rationaleRecorded).toBe(true);
  expect(typeof a1.rationaleSummary).toBe("string");
  expect(a1.summary).toContain("Recorded explanation (fake AI)");

  // API: explicit not-recorded case.
  const ex2 = await request.post(`${API}/decisions/${withoutId}/explain`, {
    headers: owner,
    data: {},
  });
  expect(ex2.status()).toBe(201);
  const a2 = (await ex2.json()) as ExplainResult;
  expect(a2.rationaleRecorded).toBe(false);
  expect(a2.rationaleSummary).toBeNull();

  // Outsider cannot explain.
  const exOut = await request.post(`${API}/decisions/${withId}/explain`, {
    headers: outsider,
    data: {},
  });
  expect(exOut.status()).toBe(404);

  // UI: open Decisions, select the unrecorded decision, explain.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Decision explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 20_000 });
  await explorer.getByRole("button", { name: /Vendor pick/ }).click({ timeout: 20_000 });

  const assistant = page.getByLabel("AI Decision Assistant", { exact: true });
  await assistant
    .getByRole("button", { name: "Explain decision", exact: true })
    .click({ timeout: 20_000 });
  await expect(page.getByLabel("Decision explanation")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Rationale was not recorded for this decision.")).toBeVisible({
    timeout: 15_000,
  });

  // UI: recorded decision shows no not-recorded notice.
  await explorer.getByRole("button", { name: /Postpone WhatsApp/ }).click({ timeout: 20_000 });
  await expect(page.getByLabel("Decision explanation")).toBeHidden({ timeout: 15_000 });
  await assistant
    .getByRole("button", { name: "Explain decision", exact: true })
    .click({ timeout: 20_000 });
  const explanation = page.getByLabel("Decision explanation");
  await expect(explanation).toBeVisible({ timeout: 30_000 });
  await expect(explanation.getByText(/Recorded rationale/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Rationale was not recorded for this decision.")).toBeHidden();
});

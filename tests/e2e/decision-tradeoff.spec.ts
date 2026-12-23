import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.7 (Wave G) — alternatives & trade-off engine: pure
 * deterministic weighted scoring. Reproducibility gate: identical
 * inputs return byte-identical outputs; weight changes flip the
 * ranking predictably; AI-assumption provenance is surfaced.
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

interface Comparison {
  ranking: string[];
  recommendedAlternativeId: string | null;
  hasAiAssumptionScores: boolean;
  recommendationDraft: string;
  alternatives: Array<{
    alternativeId: string;
    title: string;
    weightedScore: number;
    sourceCounts: {
      MEASURED: number;
      USER_ESTIMATE: number;
      AI_ASSUMPTION: number;
      UNSPECIFIED: number;
    };
  }>;
}

test("trade-off engine: reproducibility, weighting flip, provenance, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-g-${stamp}@example.com`;
  const wsName = `DecG WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision G User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Tradeoff Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Tradeoff Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const outsider = await signupViaApi("Decision G Outsider", `dec-g-out-${stamp}@example.com`);

  // Alt A: loved by customers (9) but expensive (cost 9 → normalized 1).
  // Alt B: middling value (5) but cheap (cost 1 → normalized 9).
  const createRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Sign-in approach",
      question: "How should users sign in?",
      choice: "Magic link",
      alternatives: [
        {
          id: "alt-a",
          title: "Magic link",
          criteria: [
            { dimension: "CUSTOMER_VALUE", value: 9, source: "MEASURED" },
            { dimension: "COST", value: 9, source: "AI_ASSUMPTION" },
          ],
        },
        {
          id: "alt-b",
          title: "Custom passwords",
          criteria: [
            { dimension: "CUSTOMER_VALUE", value: 5, source: "USER_ESTIMATE" },
            { dimension: "COST", value: 1, source: "USER_ESTIMATE" },
          ],
        },
      ],
      selectedAlternativeId: "alt-a",
    },
  });
  expect(createRes.status()).toBe(201);
  const decisionId = ((await createRes.json()) as { id: string }).id;

  const compare = async (body: unknown, headers: Hdrs = owner) =>
    request.post(`${API}/decisions/${decisionId}/compare`, { headers, data: body });

  // Default weights: B (5+9)/2=7 beats A (9+1)/2=5.
  const c1 = await compare({});
  expect(c1.status()).toBe(201);
  const comp1 = (await c1.json()) as Comparison;
  expect(comp1.ranking).toEqual(["alt-b", "alt-a"]);
  expect(comp1.recommendedAlternativeId).toBe("alt-b");
  expect(comp1.hasAiAssumptionScores).toBe(true);
  const altA = comp1.alternatives.find((a) => a.alternativeId === "alt-a")!;
  expect(altA.weightedScore).toBe(5);
  expect(altA.sourceCounts).toEqual({
    MEASURED: 1,
    USER_ESTIMATE: 0,
    AI_ASSUMPTION: 1,
    UNSPECIFIED: 0,
  });
  expect(comp1.recommendationDraft).toContain("not objective truth");

  // Reproducibility: identical call, identical payload.
  const c2 = await compare({});
  expect((await c2.json()) as Comparison).toEqual(comp1);

  // Sensitivity: zeroing COST weight flips the ranking to A (9 vs 5).
  const c3 = await compare({ weights: { COST: 0 } });
  const comp3 = (await c3.json()) as Comparison;
  expect(comp3.ranking).toEqual(["alt-a", "alt-b"]);
  expect(comp3.recommendedAlternativeId).toBe("alt-a");

  // Outsider cannot compare.
  expect((await compare({}, outsider)).status()).toBe(404);

  // UI: compare from the assistant panel.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Decision explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 20_000 });
  await explorer.getByRole("button", { name: /Sign-in approach/ }).click({ timeout: 20_000 });
  const assistant = page.getByLabel("AI Decision Assistant", { exact: true });
  await assistant
    .getByRole("button", { name: "Compare alternatives", exact: true })
    .click({ timeout: 20_000 });
  const comparison = page.getByLabel("Alternative comparison");
  await expect(comparison).toBeVisible({ timeout: 30_000 });
  await expect(comparison.getByText(/Custom passwords — 7\/10/)).toBeVisible({
    timeout: 15_000,
  });
  await expect(comparison.getByText(/includes AI assumptions/)).toBeVisible({
    timeout: 15_000,
  });
});

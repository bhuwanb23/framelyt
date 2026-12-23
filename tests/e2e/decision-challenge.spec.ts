import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.9 (Wave I) — AI challenge engine: seeded-weakness gate
 * (custom-auth decision must surface security, maintenance, and
 * unconsidered-alternative challenges), mode echo, outsider 404,
 * assistant panel UI. Fake provider deterministic branch; MiMo
 * probe passed the same gate 9/9 on the real model.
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

interface Critique {
  mode: string;
  summary: string;
  challenges: Array<{ dimension: string; severity: string; challenge: string }>;
  strongestObjection: string | null;
}

test("challenge engine: seeded weaknesses, modes, authz, UI", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-i-${stamp}@example.com`;
  const wsName = `DecI WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision I User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Challenge Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Challenge Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const outsider = await signupViaApi("Decision I Outsider", `dec-i-out-${stamp}@example.com`);

  const decRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Build custom authentication",
      question: "How should users authenticate?",
      choice: "Build a custom authentication system in-house",
      rationale: "We want full control.",
    },
  });
  expect(decRes.status()).toBe(201);
  const decisionId = ((await decRes.json()) as { id: string }).id;

  // TECHNICAL critique must surface the seeded weaknesses.
  const chRes = await request.post(`${API}/decisions/${decisionId}/challenge`, {
    headers: owner,
    data: { mode: "TECHNICAL" },
  });
  expect(chRes.status()).toBe(201);
  const critique = (await chRes.json()) as Critique;
  expect(critique.mode).toBe("TECHNICAL");
  expect(critique.challenges.length).toBeGreaterThanOrEqual(3);
  const blob = JSON.stringify(critique.challenges).toLowerCase();
  expect(blob).toContain("security");
  expect(blob).toContain("maintenance");
  expect(blob).toContain("alternative");

  // Default mode is CONSTRUCTIVE.
  const ch2 = await request.post(`${API}/decisions/${decisionId}/challenge`, {
    headers: owner,
    data: {},
  });
  expect(((await ch2.json()) as Critique).mode).toBe("CONSTRUCTIVE");

  // Outsider cannot challenge.
  const chOut = await request.post(`${API}/decisions/${decisionId}/challenge`, {
    headers: outsider,
    data: {},
  });
  expect(chOut.status()).toBe(404);

  // UI: select decision, challenge from the assistant panel.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Decision explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 20_000 });
  await explorer
    .getByRole("button", { name: /Build custom authentication/ })
    .click({ timeout: 20_000 });
  const assistant = page.getByLabel("AI Decision Assistant", { exact: true });
  await assistant
    .getByRole("button", { name: "Challenge assumptions", exact: true })
    .click({ timeout: 20_000 });
  const critiqueRegion = page.getByLabel("Decision critique");
  await expect(critiqueRegion).toBeVisible({ timeout: 30_000 });
  await expect(critiqueRegion.getByText(/Security responsibilities/)).toBeVisible({
    timeout: 15_000,
  });
});

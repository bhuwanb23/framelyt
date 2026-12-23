import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9 Wave E (3.9.10) — deterministic prioritization: RICE preview
 * reproducibility, missing-input honesty, ICE/MoSCoW apply persistence,
 * ranking order, VALUE_RISK formula, and the panel preview/apply flow.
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

test("roadmap prioritization: deterministic scores, ranking, panel flow", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-e10-${stamp}@example.com`;
  const wsName = `RmE10 WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap E10 User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Clinic Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Clinic Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers,
    data: { title: "Prio Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  async function createItem(title: string): Promise<string> {
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers,
      data: { roadmapId, title, itemType: "FEATURE" },
    });
    expect(res.status(), `create ${title}`).toBe(201);
    return ((await res.json()) as { id: string }).id;
  }
  const alphaId = await createItem("Alpha");
  const betaId = await createItem("Beta");

  // RICE preview reproducibility: same inputs -> same score, twice.
  const riceInput = { method: "RICE", reach: 1000, impact: 2, confidence: 0.5, effort: 8 };
  const preview1 = await request.post(`${API}/roadmaps/${roadmapId}/prioritize-preview`, {
    headers,
    data: riceInput,
  });
  expect(preview1.status()).toBe(201);
  const previewBody1 = (await preview1.json()) as { score: number; explanation: string };
  expect(previewBody1.score).toBe(125);
  expect(previewBody1.explanation).toContain("RICE score 125");
  const preview2 = await request.post(`${API}/roadmaps/${roadmapId}/prioritize-preview`, {
    headers,
    data: riceInput,
  });
  const previewBody2 = (await preview2.json()) as { score: number };
  expect(previewBody2.score).toBe(previewBody1.score);

  // Missing inputs -> null score + named missing inputs (never invented).
  const missingRes = await request.post(`${API}/roadmaps/${roadmapId}/prioritize-preview`, {
    headers,
    data: { method: "RICE", reach: 10 },
  });
  const missingBody = (await missingRes.json()) as {
    score: number | null;
    missingInputs: string[];
  };
  expect(missingBody.score).toBeNull();
  expect(missingBody.missingInputs).toEqual(
    expect.arrayContaining(["impact", "confidence", "effort"]),
  );

  // VALUE_RISK: max(8-3,0)*10 = 50.
  const vrRes = await request.post(`${API}/roadmaps/${roadmapId}/prioritize-preview`, {
    headers,
    data: { method: "VALUE_RISK", value: 8, risk: 3 },
  });
  expect(((await vrRes.json()) as { score: number }).score).toBe(50);

  // Apply ICE to Alpha (8*0.5*5=20) and MOSCOW MUST to Beta (900).
  const iceRes = await request.post(`${API}/roadmap-items/${alphaId}/prioritize`, {
    headers,
    data: { method: "ICE", impact: 8, confidence: 0.5, ease: 5 },
  });
  expect(iceRes.status()).toBe(201);
  const alpha = (await iceRes.json()) as {
    prioritization: { method: string; score: number; explanation: string } | null;
  };
  expect(alpha.prioritization?.score).toBe(20);
  expect(alpha.prioritization?.explanation).toContain("Evidence:");

  const moscowRes = await request.post(`${API}/roadmap-items/${betaId}/prioritize`, {
    headers,
    data: { method: "MOSCOW", moscowLevel: "MUST" },
  });
  expect(moscowRes.status()).toBe(201);
  expect(((await moscowRes.json()) as typeof alpha).prioritization?.score).toBe(900);

  // Ranking: Beta (900) before Alpha (20).
  const rankingRes = await request.get(`${API}/roadmaps/${roadmapId}/ranking`, { headers });
  expect(rankingRes.status()).toBe(200);
  const ranking = (await rankingRes.json()) as {
    items: Array<{ itemId: string; score: number | null; rank: number }>;
  };
  expect(ranking.items.map((i) => i.itemId)).toEqual([betaId, alphaId]);
  expect(ranking.items[0]).toMatchObject({ rank: 1, score: 900 });

  // UI: panel shows stored ICE, previews RICE 12.5, applies it.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  await page
    .getByLabel("Roadmap explorer", { exact: true })
    .getByRole("button", { name: "Prio Roadmap", exact: true })
    .click({ timeout: 20_000 });
  await page.getByLabel("Plan item Alpha", { exact: true }).click({ timeout: 20_000 });

  const panel = page.getByLabel("Roadmap prioritization", { exact: true });
  await expect(panel).toContainText(/Stored prioritization: ICE score 20/, { timeout: 15_000 });
  await fillSettled(panel.getByLabel(/reach/i), "100");
  await fillSettled(panel.getByLabel(/impact/i), "2");
  await fillSettled(panel.getByLabel(/confidence/i), "0.5");
  await fillSettled(panel.getByLabel(/effort/i), "8");
  await panel.getByRole("button", { name: /preview prioritization/i }).click({ timeout: 20_000 });
  await expect(panel).toContainText(/Preview score: 12\.5/, { timeout: 15_000 });
  await panel.getByRole("button", { name: /apply prioritization/i }).click({ timeout: 20_000 });
  await expect(panel).toContainText(/Prioritized "Alpha" \(RICE score 12\.5\)/, {
    timeout: 15_000,
  });
});

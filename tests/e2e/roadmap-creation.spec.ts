import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9 Wave B (3.9.4–3.9.5) — creation paths: built-in template apply,
 * create-from-approved-requirements, AI generate preview (fake provider:
 * hypothetical + missing capacity inputs) and apply, duplicate, JSON import.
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

test("roadmap creation: template, from-requirements, AI apply, duplicate, import", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-b-${stamp}@example.com`;
  const wsName = `RmB WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap B User");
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

  // Seed one APPROVED requirement via API (criteriaException satisfies the gate).
  const createdRes = await request.post(`${API}/projects/${projectId}/requirements`, {
    headers,
    data: {
      title: "Patients book appointments online",
      description: "Patients shall book an available appointment in a few steps.",
      criteriaException: true,
    },
  });
  expect(createdRes.status()).toBe(201);
  const reqId = ((await createdRes.json()) as { id: string }).id;
  for (const [lifecycle, expectedVersion] of [
    ["SUBMITTED", 1],
    ["IN_REVIEW", 2],
    ["APPROVED", 3],
  ] as const) {
    const patchRes = await request.patch(`${API}/requirements/${reqId}`, {
      headers,
      data: { lifecycle, expectedVersion },
    });
    expect(patchRes.status(), `walk to ${lifecycle}`).toBe(200);
  }

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const creation = page.getByLabel("Roadmap creation", { exact: true });
  await expect(creation).toBeVisible({ timeout: 15_000 });

  // Template apply (UI).
  await fillSettled(creation.getByLabel(/template roadmap title/i), "MVP launch plan");
  await creation.getByLabel(/template key/i).selectOption("MVP", { timeout: 10_000 });
  await creation.getByRole("button", { name: /apply template/i }).click({ timeout: 20_000 });
  await expect(page.getByText(/Created template roadmap "MVP launch plan"/)).toBeVisible({
    timeout: 15_000,
  });

  // Create from approved requirements (UI).
  await creation
    .getByRole("button", { name: /create from requirements/i })
    .click({ timeout: 20_000 });
  await expect(
    page.getByText(/Created "Roadmap from baseline" from approved requirements/),
  ).toBeVisible({ timeout: 15_000 });

  // AI generate preview + apply (fake provider honesty markers).
  const aiPanel = page.getByLabel("AI roadmap assistant", { exact: true });
  await fillSettled(aiPanel.getByLabel(/roadmap prompt/i), "12-week MVP roadmap");
  await aiPanel
    .getByRole("button", { name: /generate roadmap preview/i })
    .click({ timeout: 20_000 });
  const preview = page.getByLabel("AI roadmap preview", { exact: true });
  await expect(preview).toBeVisible({ timeout: 60_000 });
  await expect(preview).toContainText(/Hypothetical draft/);
  await expect(preview).toContainText(/Team capacity/);
  await expect(preview).toContainText("MVP scope (fake AI)");
  await aiPanel.getByRole("button", { name: /apply roadmap preview/i }).click({ timeout: 20_000 });
  await expect(page.getByText(/Applied AI roadmap "Roadmap: 12-week MVP roadmap"/)).toBeVisible({
    timeout: 15_000,
  });

  // API: applied roadmap has fake items; milestone has no target date.
  const listRes = await request.get(`${API}/projects/${projectId}/roadmaps`, { headers });
  const roadmaps = (await listRes.json()) as Array<{ id: string; title: string }>;
  const applied = roadmaps.find((r) => r.title.startsWith("Roadmap: 12-week MVP roadmap"));
  expect(applied).toBeTruthy();
  const itemsRes = await request.get(`${API}/roadmaps/${applied!.id}/items`, { headers });
  const items = (await itemsRes.json()) as Array<{
    title: string;
    itemType: string;
    targetDate: string | null;
  }>;
  expect(items.length).toBeGreaterThanOrEqual(4);
  const milestone = items.find((i) => i.title.includes("MVP Alpha"));
  expect(milestone?.itemType).toBe("MILESTONE");
  expect(milestone?.targetDate).toBeNull();

  // Duplicate the from-baseline roadmap (UI): select it in the explorer first.
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await explorer
    .getByRole("button", { name: "Roadmap from baseline", exact: true })
    .click({ timeout: 20_000 });
  await creation.getByRole("button", { name: /duplicate roadmap/i }).click({ timeout: 20_000 });
  await expect(
    page.getByText(/Duplicated roadmap as "Roadmap from baseline \(copy\)"/),
  ).toBeVisible({
    timeout: 15_000,
  });

  // Import items JSON into the selected roadmap (UI).
  await fillSettled(
    creation.getByLabel(/import items json/i),
    '{"items":[{"title":"Imported epic","itemType":"INITIATIVE"},{"title":"Imported feature","parentTitle":"Imported epic"}]}',
  );
  await creation.getByRole("button", { name: /import items/i }).click({ timeout: 20_000 });
  await expect(page.getByText(/Imported 2 item\(s\)/)).toBeVisible({ timeout: 15_000 });
});

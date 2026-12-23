import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9.16 (Wave J) — cross-studio integration: RELATES_TO links
 * now span requirements, goals, decisions, and opportunities through
 * the Product Brain (IMPLEMENTs stays requirement-only), and roadmap
 * items carry stable taskRefs contracts (internal/external refs that
 * round-trip through create/PATCH/clear) with a panel editor. Task
 * execution itself stays with the future Task Management feature.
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

test("roadmap integration: DECISION/OPPORTUNITY RELATES_TO links, taskRefs round-trip, panel editor", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-j-${stamp}@example.com`;
  const wsName = `RmJ WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap J User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Integration Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Integration Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers,
    data: { title: "Integration Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  async function makeItem(title: string, extra: Record<string, unknown> = {}) {
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers,
      data: { roadmapId, title, itemType: "FEATURE", ...extra },
    });
    expect(res.status(), title).toBe(201);
    return (await res.json()) as { id: string; version: number; taskRefs: unknown[] };
  }

  const checkout = await makeItem("Checkout");

  // Cross-studio entities via the Product Brain generic endpoint.
  const decisionRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers,
    data: {
      type: "DECISION",
      title: "Use Stripe for payments",
      payload: { question: "Which payment processor?", choice: "Stripe" },
    },
  });
  expect(decisionRes.status(), "create DECISION").toBe(201);
  const decisionId = ((await decisionRes.json()) as { id: string }).id;

  const oppRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers,
    data: {
      type: "OPPORTUNITY",
      title: "One-click reorder",
      payload: { problem: "Repeat checkout takes too many steps." },
    },
  });
  expect(oppRes.status(), "create OPPORTUNITY").toBe(201);
  const oppId = ((await oppRes.json()) as { id: string }).id;

  // RELATES_TO -> DECISION 201; IMPLEMENTS -> DECISION 400; RELATES_TO -> OPPORTUNITY 201.
  const relDecision = await request.post(`${API}/roadmap-items/${checkout.id}/links`, {
    headers,
    data: { targetId: decisionId, linkType: "RELATES_TO" },
  });
  expect(relDecision.status(), "RELATES_TO decision").toBe(201);

  const implDecision = await request.post(`${API}/roadmap-items/${checkout.id}/links`, {
    headers,
    data: { targetId: decisionId, linkType: "IMPLEMENTS" },
  });
  expect(implDecision.status(), "IMPLEMENTS decision rejected").toBe(400);

  const relOpp = await request.post(`${API}/roadmap-items/${checkout.id}/links`, {
    headers,
    data: { targetId: oppId, linkType: "RELATES_TO" },
  });
  expect(relOpp.status(), "RELATES_TO opportunity").toBe(201);

  const linksRes = await request.get(`${API}/roadmap-items/${checkout.id}/links`, { headers });
  expect(linksRes.status()).toBe(200);
  const links = (await linksRes.json()) as Array<{
    targetId: string;
    targetType: string;
    linkType: string;
  }>;
  expect(links.find((l) => l.targetId === decisionId)?.targetType).toBe("DECISION");
  expect(links.find((l) => l.targetId === oppId)?.targetType).toBe("OPPORTUNITY");

  // taskRefs: create-time round-trip.
  const search = await makeItem("Search", {
    taskRefs: [{ provider: "internal", externalId: "task-123", title: "Build search" }],
  });
  expect(search.taskRefs).toEqual([
    { provider: "internal", externalId: "task-123", title: "Build search" },
  ]);

  // taskRefs: PATCH set, then clear with null.
  const patchRes = await request.patch(`${API}/roadmap-items/${checkout.id}`, {
    headers,
    data: {
      taskRefs: [
        { provider: "external", externalId: "GH-42", url: "https://example.com/issues/42" },
      ],
      expectedVersion: checkout.version,
    },
  });
  expect(patchRes.status(), "PATCH taskRefs").toBe(200);
  const patched = (await patchRes.json()) as { taskRefs: unknown[]; version: number };
  expect(patched.taskRefs).toEqual([
    { provider: "external", externalId: "GH-42", url: "https://example.com/issues/42" },
  ]);

  const clearRes = await request.patch(`${API}/roadmap-items/${checkout.id}`, {
    headers,
    data: { taskRefs: null, expectedVersion: patched.version },
  });
  expect(clearRes.status(), "PATCH taskRefs null").toBe(200);
  const getRes = await request.get(`${API}/roadmap-items/${checkout.id}`, { headers });
  expect(((await getRes.json()) as { taskRefs: unknown[] }).taskRefs).toEqual([]);

  // Invalid provider rejected by schema.
  const badRef = await request.patch(`${API}/roadmap-items/${checkout.id}`, {
    headers,
    data: { taskRefs: [{ provider: "partner", externalId: "x" }], expectedVersion: 3 },
  });
  expect(badRef.status(), "invalid provider 400").toBe(400);

  // UI: separate item for the panel flow (no pre-existing links).
  await makeItem("Payments UI item");
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 15_000 });
  await explorer
    .getByRole("button", { name: "Integration Roadmap", exact: true })
    .click({ timeout: 20_000 });

  await page
    .getByLabel("Roadmap items", { exact: true })
    .getByRole("button", { name: /Payments UI item/ })
    .click({ timeout: 20_000 });

  const panel = page.getByLabel("Roadmap item links", { exact: true });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await panel.getByLabel("Link type").selectOption("RELATES_TO", { timeout: 10_000 });
  // Decision was created before the opportunity: index 1 after the placeholder.
  await panel.getByLabel("Link target").selectOption({ index: 1 }, { timeout: 10_000 });
  await panel.getByRole("button", { name: "Add link", exact: true }).click({ timeout: 20_000 });
  await expect(panel).toContainText(/RELATES_TO · Use Stripe for payments/, { timeout: 20_000 });

  await fillSettled(panel.getByLabel(/task ref external id/i), "task-777");
  await panel.getByRole("button", { name: /add task ref/i }).click({ timeout: 20_000 });
  await expect(panel).toContainText(/task-777/, { timeout: 20_000 });
});

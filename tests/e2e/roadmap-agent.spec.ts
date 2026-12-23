import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.9.15 (Wave I) — roadmap agent operations: tool registry over
 * existing services as the caller (read/add_item persist, viewer
 * write 403, outsider 404), propose_update computes a diff and writes
 * NOTHING (canonical version unchanged), compare_scenarios through
 * the registry, fake-AI plan drafting returns ≥1 unexecuted call with
 * zero writes, and the agent panel UI.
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

async function signupViaApi(name: string, email: string): Promise<{ Cookie: string }> {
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

test("roadmap agent: tools run as caller, propose_update writes nothing, fake plan zero writes, panel UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-i-${stamp}@example.com`;
  const wsName = `RmI WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap I User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Agent Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Agent Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const wsList = await request.get(`${API}/workspaces`, { headers: owner });
  expect(wsList.status()).toBe(200);
  const workspaces = (await wsList.json()) as Array<{ id: string; name: string }>;
  const workspaceId = workspaces.find((w) => w.name === wsName)!.id;

  const viewerEmail = `rm-i-viewer-${stamp}@example.com`;
  const viewer = await signupViaApi("Roadmap I Viewer", viewerEmail);
  const addRes = await request.post(`${API}/workspaces/${workspaceId}/members`, {
    headers: owner,
    data: { email: viewerEmail, role: "viewer" },
  });
  expect(addRes.status(), "add viewer member").toBe(201);
  const outsider = await signupViaApi("Roadmap I Outsider", `rm-i-out-${stamp}@example.com`);

  // Seed roadmap + Alpha item.
  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers: owner,
    data: { title: "Agent Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;
  const run = (hdrs: { Cookie: string }, body: unknown) =>
    request.post(`${API}/roadmaps/${roadmapId}/agent/run`, { headers: hdrs, data: body });

  const alphaRes = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
    headers: owner,
    data: {
      roadmapId,
      title: "Alpha",
      itemType: "FEATURE",
      estimateValue: 2,
      estimateUnit: "PERSON_DAYS",
    },
  });
  expect(alphaRes.status()).toBe(201);
  const alpha = (await alphaRes.json()) as { id: string; version: number };

  // roadmap.read
  const readRes = await run(owner, { tool: "roadmap.read", input: { includeItems: true } });
  expect(readRes.status()).toBe(201);
  const readJson = (await readRes.json()) as {
    result: { roadmap: { title: string }; items: Array<{ id: string }> };
  };
  expect(readJson.result.roadmap.title).toBe("Agent Roadmap");
  expect(readJson.result.items.map((i) => i.id)).toContain(alpha.id);

  // roadmap.add_item persists.
  const addItemRes = await run(owner, {
    tool: "roadmap.add_item",
    input: {
      title: "Agent added",
      itemType: "FEATURE",
      estimateValue: 1,
      estimateUnit: "PERSON_DAYS",
    },
  });
  expect(addItemRes.status()).toBe(201);
  const itemsRes = await request.get(`${API}/roadmaps/${roadmapId}/items`, { headers: owner });
  expect(itemsRes.status()).toBe(200);
  const itemTitles = ((await itemsRes.json()) as Array<{ title: string }>).map((i) => i.title);
  expect(itemTitles).toContain("Agent added");

  // roadmap.propose_update: diff only, canonical byte-identical (version intact).
  const beforeRes = await request.get(`${API}/roadmap-items/${alpha.id}`, { headers: owner });
  const before = (await beforeRes.json()) as { title: string; version: number };
  const proposeRes = await run(owner, {
    tool: "roadmap.propose_update",
    input: { updates: [{ itemId: alpha.id, fields: { title: "Alpha revised", priority: 700 } }] },
  });
  expect(proposeRes.status()).toBe(201);
  const proposeJson = (await proposeRes.json()) as {
    result: {
      applied: boolean;
      proposed: Array<{ changes: Record<string, { from: unknown; to: unknown }> }>;
    };
  };
  expect(proposeJson.result.applied).toBe(false);
  expect(proposeJson.result.proposed[0]?.changes.title).toEqual({
    from: "Alpha",
    to: "Alpha revised",
  });
  const afterRes = await request.get(`${API}/roadmap-items/${alpha.id}`, { headers: owner });
  const after = (await afterRes.json()) as { title: string; version: number };
  expect(after.title).toBe("Alpha");
  expect(after.version).toBe(before.version);

  // Viewer: read + propose OK, add_item 403. Outsider: 404.
  expect((await run(viewer, { tool: "roadmap.read", input: {} })).status()).toBe(201);
  expect(
    (
      await run(viewer, {
        tool: "roadmap.add_item",
        input: { title: "Viewer item", itemType: "FEATURE" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await run(viewer, {
        tool: "roadmap.propose_update",
        input: { updates: [{ itemId: alpha.id, fields: { priority: 5 } }] },
      })
    ).status(),
  ).toBe(201);
  expect((await run(outsider, { tool: "roadmap.read", input: {} })).status()).toBe(404);

  // compare_scenarios via the registry.
  const scenA = await request.post(`${API}/roadmaps/${roadmapId}/scenarios`, {
    headers: owner,
    data: { name: "Base", assumptions: { startDate: "2026-01-05" } },
  });
  expect(scenA.status(), "scenario A").toBe(201);
  const scenB = await request.post(`${API}/roadmaps/${roadmapId}/scenarios`, {
    headers: owner,
    data: {
      name: "Delayed",
      assumptions: {
        startDate: "2026-01-05",
        delays: [{ itemId: alpha.id, extraWorkingDays: 2 }],
      },
    },
  });
  expect(scenB.status(), "scenario B").toBe(201);
  const aId = ((await scenA.json()) as { id: string }).id;
  const bId = ((await scenB.json()) as { id: string }).id;
  const compareRes = await run(owner, {
    tool: "roadmap.compare_scenarios",
    input: { scenarioAId: aId, scenarioBId: bId },
  });
  expect(compareRes.status()).toBe(201);
  const compareJson = (await compareRes.json()) as {
    result: { finishShiftWorkingDays: number | null; b: { name: string } };
  };
  expect(compareJson.result.b.name).toBe("Delayed");
  expect(compareJson.result.finishShiftWorkingDays).toBe(2);

  // Fake-AI plan: ≥1 call, executed:false, zero writes (item count steady).
  const countBefore = (
    (await (
      await request.get(`${API}/roadmaps/${roadmapId}/items`, { headers: owner })
    ).json()) as unknown[]
  ).length;
  const planRes = await request.post(`${API}/roadmaps/${roadmapId}/agent/plan`, {
    headers: owner,
    data: { prompt: "Replan our MVP roadmap after removing social login." },
  });
  expect(planRes.status()).toBe(201);
  const planJson = (await planRes.json()) as {
    executed: boolean;
    calls: Array<{ tool: string }>;
  };
  expect(planJson.executed).toBe(false);
  expect(planJson.calls.length).toBeGreaterThanOrEqual(1);
  expect(planJson.calls[0]?.tool).toBe("roadmap.read");
  const countAfter = (
    (await (
      await request.get(`${API}/roadmaps/${roadmapId}/items`, { headers: owner })
    ).json()) as unknown[]
  ).length;
  expect(countAfter).toBe(countBefore);

  // UI: reload (API-seeded roadmap), open Roadmaps, run read + draft plan.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 15_000 });
  await explorer
    .getByRole("button", { name: "Agent Roadmap", exact: true })
    .click({ timeout: 20_000 });

  const panel = page.getByLabel("Roadmap agent", { exact: true });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await panel.getByRole("button", { name: /run tool/i }).click({ timeout: 20_000 });
  await expect(panel.getByLabel("Agent tool result")).toContainText("Agent Roadmap", {
    timeout: 20_000,
  });

  await fillSettled(panel.getByLabel(/agent plan prompt/i), "Replan after removing social login");
  await panel.getByRole("button", { name: /draft plan/i }).click({ timeout: 20_000 });
  await expect(panel).toContainText("roadmap.read", { timeout: 20_000 });
  await expect(panel).toContainText(/not executed/i, { timeout: 15_000 });
});

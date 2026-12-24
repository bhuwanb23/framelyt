import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.15 (Wave C) — change simulation: hypothetical delay
 * replays over an isolated roadmap clone via the schedule engine,
 * persisted with canonicalUnchanged proof, cross-project roadmap
 * rejected, viewer forbidden, comparison block in the panel UI.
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

interface SimDto {
  id: string;
  changeRequestId: string;
  roadmapId: string;
  kind: string;
  canonicalUnchanged: boolean;
  output: {
    deltas: {
      baselineFinish: string | null;
      scenarioFinish: string | null;
      finishShiftWorkingDays: number;
      delayedItemIds: string[];
      criticalPathChanged: boolean;
    };
  };
}

test("change simulation: delay replay, canonical invariant, authz, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-c-${stamp}@example.com`;
  const wsName = `DecC WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Simulation C User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Simulation Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Simulation Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const workspaceId = (
    (await (await request.get(`${API}/workspaces`, { headers: owner })).json()) as Array<{
      id: string;
      name: string;
    }>
  ).find((w) => w.name === wsName)!.id;

  const viewer = await signupViaApi("Simulation Viewer", `dec-c-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-c-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);

  // Roadmap: Feature A (10 person-days) -> Feature B depends on A.
  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers: owner,
    data: { title: "WhatsApp Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  const itemARes = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
    headers: owner,
    data: {
      roadmapId,
      title: "WhatsApp sender",
      itemType: "FEATURE",
      estimateValue: 10,
      estimateUnit: "PERSON_DAYS",
    },
  });
  expect(itemARes.status()).toBe(201);
  const itemA = (await itemARes.json()) as { id: string; version: number };
  const itemBRes = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
    headers: owner,
    data: {
      roadmapId,
      title: "WhatsApp templates",
      itemType: "FEATURE",
      estimateValue: 5,
      estimateUnit: "PERSON_DAYS",
    },
  });
  expect(itemBRes.status()).toBe(201);
  const itemB = (await itemBRes.json()) as { id: string; version: number };
  expect(
    (
      await request.post(`${API}/roadmap-items/${itemB.id}/dependencies`, {
        headers: owner,
        data: { targetId: itemA.id, direction: "DEPENDS_ON" },
      })
    ).status(),
  ).toBe(201);

  const crRes = await request.post(`${API}/projects/${projectId}/change-requests`, {
    headers: owner,
    data: { title: "Postpone WhatsApp by six weeks", reason: "Vendor delay" },
  });
  expect(crRes.status()).toBe(201);
  const crId = ((await crRes.json()) as { id: string }).id;

  // Simulate: delay Feature A by 30 working days (~six weeks).
  const simRes = await request.post(`${API}/change-requests/${crId}/simulate`, {
    headers: owner,
    data: {
      roadmapId,
      kind: "DELAY",
      label: "Postpone WhatsApp integration by six weeks",
      assumptions: { delays: [{ itemId: itemA.id, extraWorkingDays: 30 }] },
    },
  });
  expect(simRes.status()).toBe(201);
  const sim = (await simRes.json()) as SimDto;
  expect(sim.changeRequestId).toBe(crId);
  expect(sim.kind).toBe("DELAY");
  expect(sim.canonicalUnchanged).toBe(true);
  expect(sim.output.deltas.finishShiftWorkingDays).toBeGreaterThan(0);
  expect(sim.output.deltas.delayedItemIds).toContain(itemB.id);

  // Canonical state untouched: item versions identical after simulation.
  const itemAAfter = (await (
    await request.get(`${API}/roadmap-items/${itemA.id}`, { headers: owner })
  ).json()) as { version: number };
  expect(itemAAfter.version).toBe(itemA.version);

  // List + get round-trip.
  const listed = (await (
    await request.get(`${API}/change-requests/${crId}/simulations`, { headers: owner })
  ).json()) as SimDto[];
  expect(listed.some((s) => s.id === sim.id)).toBe(true);
  const got = (await (
    await request.get(`${API}/change-simulations/${sim.id}`, { headers: viewer })
  ).json()) as SimDto;
  expect(got.id).toBe(sim.id);

  // Viewer cannot run a simulation.
  expect(
    (
      await request.post(`${API}/change-requests/${crId}/simulate`, {
        headers: viewer,
        data: {
          roadmapId,
          kind: "DELAY",
          assumptions: { delays: [{ itemId: itemA.id, extraWorkingDays: 5 }] },
        },
      })
    ).status(),
  ).toBe(403);

  // Cross-project roadmap rejected.
  const pj2 = (await (
    await request.post(`${API}/workspaces/${workspaceId}/projects`, {
      headers: owner,
      data: { name: `Foreign C ${stamp}` },
    })
  ).json()) as { id: string };
  const foreignRoadmap = (await (
    await request.post(`${API}/projects/${pj2.id}/roadmaps`, {
      headers: owner,
      data: { title: "Foreign Roadmap" },
    })
  ).json()) as { id: string };
  expect(
    (
      await request.post(`${API}/change-requests/${crId}/simulate`, {
        headers: owner,
        data: { roadmapId: foreignRoadmap.id, kind: "DELAY", assumptions: {} },
      })
    ).status(),
  ).toBe(400);

  // UI: simulation panel controls + comparison result.
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.locator('section[aria-label="Change simulation"]');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByLabel("Simulation roadmap")).toBeVisible({ timeout: 20_000 });
  await panel.getByRole("button", { name: "Run simulation" }).click({ timeout: 20_000 });
  await expect(panel.getByText(/Simulation — finish shifts by/).first()).toBeVisible({
    timeout: 30_000,
  });
});

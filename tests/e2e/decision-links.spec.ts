import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.10 (Wave J) — decision relationship intelligence:
 * link CRUD over the Relationship engine incl. appended types
 * (SUPPORTS), supersession traversal, related discovery via
 * shared neighbors, missing-link detection, authz, links panel UI.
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

interface LinksView {
  outgoing: Array<{ type: string; targetId: string }>;
  incoming: Array<{ type: string; sourceId: string }>;
}
interface Chain {
  ancestors: Array<{ id: string }>;
  successors: Array<{ id: string }>;
}
interface Related {
  decision: { id: string };
  sharedEntityIds: string[];
  viaSupersession: boolean;
}
interface Missing {
  unlinkedApproved: Array<{ id: string }>;
  decisionsWithoutSelectedAlternative: Array<{ id: string }>;
}

test("decision links: CRUD, append types, traversal, discovery, missing, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-j-${stamp}@example.com`;
  const wsName = `DecJ WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision J User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Links Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Links Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const wsList = await request.get(`${API}/workspaces`, { headers: owner });
  const workspaceId = ((await wsList.json()) as Array<{ id: string; name: string }>).find(
    (w) => w.name === wsName,
  )!.id;
  const viewer = await signupViaApi("Decision J Viewer", `dec-j-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-j-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Decision J Outsider", `dec-j-out-${stamp}@example.com`);

  const seedDecision = async (key: string, title: string, status: string) => {
    const res = await request.post(`${API}/projects/${projectId}/entities`, {
      headers: owner,
      data: {
        type: "DECISION",
        title,
        payload: { question: "Q?", choice: "C", decisionKey: key, lifecycleStatus: status },
      },
    });
    expect(res.status(), title).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };
  const aId = await seedDecision("DEC-201", "Usage pricing now", "APPROVED");
  const bId = await seedDecision("DEC-200", "Per-seat pricing old", "APPROVED");
  const cId = await seedDecision("DEC-202", "Lonely approved choice", "APPROVED");

  const goalRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "GOAL",
      title: "Grow revenue",
      payload: { outcome: "Revenue +20% YoY" },
    },
  });
  expect(goalRes.status()).toBe(201);
  const goalId = ((await goalRes.json()) as { id: string }).id;

  const link = (from: string, body: unknown, headers: Hdrs = owner) =>
    request.post(`${API}/decisions/${from}/links`, { headers, data: body });

  // Appended blueprint type + supersession via the decisions surface.
  expect((await link(aId, { targetId: goalId, type: "SUPPORTS" })).status()).toBe(201);
  expect((await link(aId, { targetId: bId, type: "SUPERSEDES" })).status()).toBe(201);
  expect((await link(bId, { targetId: goalId, type: "RELATES_TO" })).status()).toBe(201);
  // Self-link rejected by the graph engine.
  expect((await link(aId, { targetId: aId, type: "RELATES_TO" })).status()).toBe(400);
  // Viewer cannot create links.
  expect((await link(aId, { targetId: goalId, type: "REFERENCES" }, viewer)).status()).toBe(403);

  const linksRes = await request.get(`${API}/decisions/${aId}/links`, { headers: owner });
  expect(linksRes.status()).toBe(200);
  const links = (await linksRes.json()) as LinksView;
  expect(links.outgoing.map((r) => r.type)).toEqual(
    expect.arrayContaining(["SUPPORTS", "SUPERSEDES"]),
  );
  expect(links.incoming).toEqual([]);

  // Supersession traversal both directions.
  const chainB = (await (
    await request.get(`${API}/decisions/${bId}/supersession-chain`, { headers: owner })
  ).json()) as Chain;
  expect(chainB.successors.map((d) => d.id)).toEqual([aId]);
  expect(chainB.ancestors).toEqual([]);
  const chainA = (await (
    await request.get(`${API}/decisions/${aId}/supersession-chain`, { headers: owner })
  ).json()) as Chain;
  expect(chainA.ancestors.map((d) => d.id)).toEqual([bId]);

  // Related discovery: B relates to A via shared goal + supersession.
  const related = (await (
    await request.get(`${API}/decisions/${bId}/related`, { headers: owner })
  ).json()) as Related[];
  const relA = related.find((r) => r.decision.id === aId);
  expect(relA).toBeTruthy();
  expect(relA!.sharedEntityIds).toContain(goalId);
  expect(relA!.viaSupersession).toBe(true);

  // Missing links: C approved+unlinked; A/B linked.
  const missing = (await (
    await request.get(`${API}/projects/${projectId}/decisions/missing-links`, {
      headers: owner,
    })
  ).json()) as Missing;
  const unlinkedIds = missing.unlinkedApproved.map((d) => d.id);
  expect(unlinkedIds).toContain(cId);
  expect(unlinkedIds).not.toContain(aId);
  expect(unlinkedIds).not.toContain(bId);

  // Outsider cannot read links.
  expect((await request.get(`${API}/decisions/${aId}/links`, { headers: outsider })).status()).toBe(
    404,
  );

  // UI: links panel shows the SUPPORTS edge with the goal title.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Decision explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 20_000 });
  await explorer.getByRole("button", { name: /Usage pricing now/ }).click({ timeout: 20_000 });
  const panel = page.getByLabel("Decision links", { exact: true });
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/SUPPORTS → Grow revenue/)).toBeVisible({ timeout: 20_000 });
});

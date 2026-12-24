import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.2 (Wave 2) — hybrid presentation data model:
 * PRESENTATION/SLIDE payload entities, deck<->slide structure,
 * element CRUD, optimistic version checks, status transitions,
 * revision history, and per-endpoint authz.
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

interface DeckView {
  id: string;
  title: string;
  status: string;
  slideIds: string[];
  version: number;
}
interface SlideView {
  id: string;
  presentationId: string;
  order: number;
  elements: Array<{ id: string; kind: string; text?: string }>;
  version: number;
}
interface SlideSummary {
  id: string;
  order: number;
  elementCount: number;
}

const textEl = (id: string) => ({
  id,
  kind: "TEXT",
  x: 40,
  y: 60,
  width: 800,
  height: 90,
  text: "Hello launch",
});
const shapeEl = (id: string) => ({
  id,
  kind: "SHAPE",
  x: 40,
  y: 200,
  width: 300,
  height: 120,
  shape: "RECT",
  fill: "#2563eb",
});
const chartEl = (id: string) => ({
  id,
  kind: "CHART",
  x: 40,
  y: 200,
  width: 600,
  height: 300,
  chartType: "BAR",
  data: { labels: ["Q1"], values: [3] },
});

test("presentation data: deck/slide/element CRUD, versions, authz", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-data-${stamp}@example.com`;
  const wsName = `PresData WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Pres User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Pres Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Pres Project").first()).toBeVisible({ timeout: 15_000 });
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

  const viewer = await signupViaApi("Pres Viewer", `pres-data-view-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `pres-data-view-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Pres Outsider", `pres-data-out-${stamp}@example.com`);

  const getDeck = async (headers: Hdrs, id: string) =>
    (await (await request.get(`${API}/presentations/${id}`, { headers })).json()) as DeckView;

  // Create deck.
  const deckRes = await request.post(`${API}/projects/${projectId}/presentations`, {
    headers: owner,
    data: { title: "Launch Deck", description: "Q3 launch narrative" },
  });
  expect(deckRes.status(), "create deck").toBe(201);
  const deck = (await deckRes.json()) as DeckView;
  expect(deck.status).toBe("DRAFT");
  expect(deck.slideIds).toEqual([]);
  expect(deck.version).toBe(1);

  // Viewer cannot create; outsider cannot list.
  expect(
    (
      await request.post(`${API}/projects/${projectId}/presentations`, {
        headers: viewer,
        data: { title: "Viewer Deck" },
      })
    ).status(),
    "viewer create 403",
  ).toBe(403);
  expect(
    (
      await request.get(`${API}/projects/${projectId}/presentations`, { headers: outsider })
    ).status(),
    "outsider list 404",
  ).toBe(404);
  expect((await request.get(`${API}/presentations/${deck.id}`, { headers: viewer })).status()).toBe(
    200,
  );
  expect(
    (await request.get(`${API}/presentations/${deck.id}`, { headers: outsider })).status(),
  ).toBe(404);

  // Slides: structural adds need the deck version.
  const s1Res = await request.post(`${API}/presentations/${deck.id}/slides`, {
    headers: owner,
    data: { expectedVersion: deck.version },
  });
  expect(s1Res.status(), "add slide 1").toBe(201);
  const slide1 = (await s1Res.json()) as SlideView;
  expect(slide1.order).toBe(0);
  expect(slide1.elements).toEqual([]);

  const deckV2 = await getDeck(owner, deck.id);
  expect(deckV2.version).toBe(2);
  expect(deckV2.slideIds).toEqual([slide1.id]);

  const staleSlide = await request.post(`${API}/presentations/${deck.id}/slides`, {
    headers: owner,
    data: { expectedVersion: 1 },
  });
  expect(staleSlide.status(), "stale deck version on add slide").toBe(409);

  const s2Res = await request.post(`${API}/presentations/${deck.id}/slides`, {
    headers: owner,
    data: { expectedVersion: 2, elements: [textEl("t-1")] },
  });
  expect(s2Res.status(), "add slide 2 with text").toBe(201);
  const slide2 = (await s2Res.json()) as SlideView;
  expect(slide2.order).toBe(1);
  expect(slide2.elements).toHaveLength(1);

  // Slide content update (slide version checked).
  const upd = await request.patch(`${API}/slides/${slide1.id}`, {
    headers: owner,
    data: { elements: [shapeEl("sh-1")], expectedVersion: slide1.version },
  });
  expect(upd.status(), "update slide1 elements").toBe(200);
  const slide1V2 = (await upd.json()) as SlideView;
  expect(slide1V2.version).toBe(slide1.version + 1);
  expect(slide1V2.elements[0]?.kind).toBe("SHAPE");

  const staleUpd = await request.patch(`${API}/slides/${slide1.id}`, {
    headers: owner,
    data: { elements: [], expectedVersion: 99 },
  });
  expect(staleUpd.status(), "stale slide version 409").toBe(409);

  // Element ops on slide2.
  const addEl = await request.post(`${API}/slides/${slide2.id}/elements`, {
    headers: owner,
    data: { element: chartEl("ch-1"), expectedVersion: slide2.version },
  });
  expect(addEl.status(), "add chart element").toBe(201);
  const slide2V2 = (await addEl.json()) as SlideView;
  expect(slide2V2.elements).toHaveLength(2);

  const dupEl = await request.post(`${API}/slides/${slide2.id}/elements`, {
    headers: owner,
    data: { element: chartEl("ch-1"), expectedVersion: slide2V2.version },
  });
  expect(dupEl.status(), "duplicate element id 409").toBe(409);

  const putEl = await request.put(`${API}/slides/${slide2.id}/elements/ch-1`, {
    headers: owner,
    data: {
      element: { ...chartEl("ch-1"), data: { labels: ["Q1", "Q2"], values: [3, 5] } },
      expectedVersion: slide2V2.version,
    },
  });
  expect(putEl.status(), "replace chart element").toBe(200);

  const delEl = await request.delete(`${API}/slides/${slide2.id}/elements/ch-1`, {
    headers: owner,
    data: { expectedVersion: slide2V2.version + 1 },
  });
  expect(delEl.status(), "delete chart element").toBe(200);
  expect(((await delEl.json()) as SlideView).elements).toHaveLength(1);

  // Reorder + summaries.
  const deckNow = await getDeck(owner, deck.id);
  const badReorder = await request.post(`${API}/presentations/${deck.id}/slides/reorder`, {
    headers: owner,
    data: { slideIds: [slide1.id], expectedVersion: deckNow.version },
  });
  expect(badReorder.status(), "non-permutation reorder 400").toBe(400);

  const reorder = await request.post(`${API}/presentations/${deck.id}/slides/reorder`, {
    headers: owner,
    data: { slideIds: [slide2.id, slide1.id], expectedVersion: deckNow.version },
  });
  expect(reorder.status(), "reorder slides").toBe(201);
  const summaries = (await (
    await request.get(`${API}/presentations/${deck.id}/slides`, { headers: owner })
  ).json()) as SlideSummary[];
  expect(summaries.map((s) => s.id)).toEqual([slide2.id, slide1.id]);
  expect(summaries.map((s) => s.order)).toEqual([0, 1]);

  // Transitions: submit ok, publish from IN_REVIEW invalid.
  const deckNow2 = await getDeck(owner, deck.id);
  const submit = await request.post(`${API}/presentations/${deck.id}/transition`, {
    headers: owner,
    data: { action: "submit", expectedVersion: deckNow2.version },
  });
  expect(submit.status(), "submit transition").toBe(201);
  expect(((await submit.json()) as DeckView).status).toBe("IN_REVIEW");

  const deckNow3 = await getDeck(owner, deck.id);
  const badPublish = await request.post(`${API}/presentations/${deck.id}/transition`, {
    headers: owner,
    data: { action: "publish", expectedVersion: deckNow3.version },
  });
  expect(badPublish.status(), "publish from IN_REVIEW 409").toBe(409);

  // History covers created..current versions.
  const history = (await (
    await request.get(`${API}/presentations/${deck.id}/history`, { headers: owner })
  ).json()) as Array<{ version: number; summary: string | null }>;
  expect(history.length).toBeGreaterThanOrEqual(4);
  expect(history[0]?.summary).toBe("created");

  // Delete slide2 (deck version checked), then it is gone.
  const deckNow4 = await getDeck(owner, deck.id);
  const del = await request.delete(`${API}/slides/${slide2.id}`, {
    headers: owner,
    data: { expectedVersion: deckNow4.version },
  });
  expect(del.status(), "delete slide").toBe(200);
  expect(await del.json()).toEqual({ deleted: true });
  expect((await getDeck(owner, deck.id)).slideIds).toEqual([slide1.id]);
  expect((await request.get(`${API}/slides/${slide2.id}`, { headers: owner })).status()).toBe(404);
});

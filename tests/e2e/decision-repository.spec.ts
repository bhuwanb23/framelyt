import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.5 (Wave E) — decision log/repository: SUPERSEDES
 * annotation on list + detail DTOs, authoritative-only surfacing
 * (APPROVED and not superseded), chronology order control,
 * category/status/owner/search-by-key filters, reviewDueAt
 * round-trip, outsider 404.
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

interface Decision {
  id: string;
  decisionKey: string | null;
  title: string;
  status: string;
  category: string | null;
  ownerId: string | null;
  reviewDueAt: string | null;
  supersededByDecisionId: string | null;
  supersedesDecisionIds: string[];
  createdAt: string;
}

test("decision repository: supersession, authoritative surfacing, filters, ordering", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-e-${stamp}@example.com`;
  const wsName = `DecE WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision E User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Repository Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Repository Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const sessionRes = await request.get(`${API}/auth/get-session`, { headers: owner });
  const ownerId = ((await sessionRes.json()) as { user: { id: string } }).user.id;
  expect(ownerId).toBeTruthy();
  const outsider = await signupViaApi("Decision E Outsider", `dec-e-out-${stamp}@example.com`);

  // Seed an APPROVED decision with explicit key/owner/review date.
  const seed = async (title: string, payload: Record<string, unknown>) => {
    const res = await request.post(`${API}/projects/${projectId}/entities`, {
      headers: owner,
      data: { type: "DECISION", title, payload },
    });
    expect(res.status(), title).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };
  const oldId = await seed("Per-seat pricing", {
    question: "How do we price seats?",
    choice: "Flat per-seat price",
    decisionKey: "DEC-100",
    lifecycleStatus: "APPROVED",
    category: "PRICING",
    ownerId,
    reviewDueAt: "2027-01-15T00:00:00.000Z",
  });
  const newId = await seed("Usage-based pricing", {
    question: "How do we price seats?",
    choice: "Usage-based pricing",
    decisionKey: "DEC-101",
    lifecycleStatus: "APPROVED",
    category: "PRICING",
  });

  // A live draft created through the decision service.
  const draftRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Pricing experiment backlog",
      question: "Which pricing experiments run next?",
      choice: "Defer",
      category: "FEATURE_SCOPE",
      reviewDueAt: "2027-03-01T00:00:00.000Z",
    },
  });
  expect(draftRes.status()).toBe(201);
  const draft = (await draftRes.json()) as Decision;
  expect(draft.reviewDueAt).toBe("2027-03-01T00:00:00.000Z");

  // Supersession edge: new supersedes old.
  const relRes = await request.post(`${API}/entities/${newId}/relationships`, {
    headers: owner,
    data: { targetId: oldId, type: "SUPERSEDES" },
  });
  expect(relRes.status()).toBe(201);

  const list = async (qs = ""): Promise<Decision[]> => {
    const res = await request.get(`${API}/projects/${projectId}/decisions${qs}`, {
      headers: owner,
    });
    expect(res.status()).toBe(200);
    return (await res.json()) as Decision[];
  };
  const byId = (rows: Decision[], id: string) => rows.find((d) => d.id === id);

  // Supersession annotation on list + detail, review date surfaces.
  const all = await list();
  expect(byId(all, oldId)?.supersededByDecisionId).toBe(newId);
  expect(byId(all, oldId)?.reviewDueAt).toBe("2027-01-15T00:00:00.000Z");
  expect(byId(all, newId)?.supersedesDecisionIds).toContain(oldId);
  expect(byId(all, newId)?.supersededByDecisionId).toBeNull();
  const oldGet = await request.get(`${API}/decisions/${oldId}`, { headers: owner });
  expect(((await oldGet.json()) as Decision).supersededByDecisionId).toBe(newId);

  // Authoritative-only: approved + not superseded, drafts excluded.
  const authoritative = await list("?authoritativeOnly=true");
  const authIds = authoritative.map((d) => d.id);
  expect(authIds).toContain(newId);
  expect(authIds).not.toContain(oldId);
  expect(authIds).not.toContain(draft.id);
  expect(authoritative.every((d) => d.status === "APPROVED")).toBe(true);

  // Chronology: desc is the exact reverse of asc.
  const ascIds = (await list("?order=asc")).map((d) => d.id);
  const descIds = (await list("?order=desc")).map((d) => d.id);
  expect(descIds).toEqual([...ascIds].reverse());

  // Filters: category, status, owner, search by DEC key.
  const pricing = await list("?category=PRICING");
  expect(pricing.map((d) => d.id).sort()).toEqual([newId, oldId].sort());
  const approved = await list("?status=APPROVED");
  expect(approved.map((d) => d.id)).toEqual(expect.arrayContaining([oldId, newId]));
  expect(approved.map((d) => d.id)).not.toContain(draft.id);
  const owned = await list(`?ownerId=${ownerId}`);
  expect(owned.map((d) => d.id)).toContain(oldId);
  expect(owned.map((d) => d.id)).not.toContain(draft.id);
  const byKey = await list("?search=DEC-100");
  expect(byKey.map((d) => d.id)).toEqual([oldId]);

  // Outsider cannot read the repository.
  const outsiderList = await request.get(`${API}/projects/${projectId}/decisions`, {
    headers: outsider,
  });
  expect(outsiderList.status()).toBe(404);
});

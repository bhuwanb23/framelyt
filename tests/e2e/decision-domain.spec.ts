import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.2 (Wave B) — hybrid decision domain: DECISION entity
 * canonical with additive payload (DEC key sequencing, lifecycle
 * DRAFT start, alternatives round-trip), legacy ACCEPTED rows read
 * as APPROVED, version-checked updates with revision history,
 * viewer/outsider/anon authorization classes.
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
  alternatives: Array<{ id: string; title: string }>;
  version: number;
  evidenceCount: number;
}

test("decision domain: create/sequence/legacy-alias/update/history/authz", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-b-${stamp}@example.com`;
  const wsName = `DecB WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision B User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Decision Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Decision Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const wsList = await request.get(`${API}/workspaces`, { headers: owner });
  const workspaces = (await wsList.json()) as Array<{ id: string; name: string }>;
  const workspaceId = workspaces.find((w) => w.name === wsName)!.id;
  const viewer = await signupViaApi("Decision B Viewer", `dec-b-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-b-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Decision B Outsider", `dec-b-out-${stamp}@example.com`);

  // Create: DEC-001 sequencing, DRAFT start, alternatives round-trip.
  const altId = "alt-invite-1";
  const createRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Email authentication",
      question: "How should users sign in for MVP?",
      choice: "Email + magic link",
      category: "TECHNICAL_ARCHITECTURE",
      rationale: "Passwordless reduces support burden.",
      assumptions: ["Users tolerate email latency"],
      alternatives: [
        { id: altId, title: "Custom passwords", description: "Full DIY auth" },
        { id: "alt-invite-2", title: "Magic link", description: "Email link sign-in" },
      ],
      selectedAlternativeId: "alt-invite-2",
    },
  });
  expect(createRes.status()).toBe(201);
  const dec1 = (await createRes.json()) as Decision;
  expect(dec1.decisionKey).toBe("DEC-001");
  expect(dec1.status).toBe("DRAFT");
  expect(dec1.category).toBe("TECHNICAL_ARCHITECTURE");
  expect(dec1.alternatives.map((a) => a.id)).toContain(altId);
  expect(dec1.version).toBe(1);
  expect(dec1.evidenceCount).toBe(0);

  const create2Res = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: { title: "Social login", question: "Add social login?", choice: "Defer to Phase 2" },
  });
  expect(create2Res.status()).toBe(201);
  expect(((await create2Res.json()) as Decision).decisionKey).toBe("DEC-002");

  // Legacy row via generic entities: ACCEPTED reads as APPROVED, key null.
  const legacyRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "DECISION",
      title: "Legacy choice",
      payload: { question: "Old Q?", choice: "Old A", decisionStatus: "ACCEPTED" },
    },
  });
  expect(legacyRes.status()).toBe(201);
  const legacyId = ((await legacyRes.json()) as { id: string }).id;
  const legacyGet = await request.get(`${API}/decisions/${legacyId}`, { headers: owner });
  expect(legacyGet.status()).toBe(200);
  const legacy = (await legacyGet.json()) as Decision;
  expect(legacy.status).toBe("APPROVED");
  expect(legacy.decisionKey).toBeNull();

  // Update: version bump + revision history; stale version 409.
  const patchRes = await request.patch(`${API}/decisions/${dec1.id}`, {
    headers: owner,
    data: { title: "Email authentication (revised)", expectedVersion: 1 },
  });
  expect(patchRes.status()).toBe(200);
  const patched = (await patchRes.json()) as Decision;
  expect(patched.version).toBe(2);
  expect(patched.title).toBe("Email authentication (revised)");
  expect(patched.decisionKey).toBe("DEC-001");

  const staleRes = await request.patch(`${API}/decisions/${dec1.id}`, {
    headers: owner,
    data: { title: "Stale", expectedVersion: 1 },
  });
  expect(staleRes.status()).toBe(409);

  const historyRes = await request.get(`${API}/decisions/${dec1.id}/history`, { headers: owner });
  expect(historyRes.status()).toBe(200);
  const history = (await historyRes.json()) as Array<{
    version: number;
    snapshot: { title: string };
  }>;
  expect(history.map((h) => h.version)).toEqual([1, 2]);
  expect(history[1]!.snapshot.title).toBe("Email authentication (revised)");

  // List filters.
  const listRes = await request.get(`${API}/projects/${projectId}/decisions?status=DRAFT`, {
    headers: owner,
  });
  expect(listRes.status()).toBe(200);
  const drafts = (await listRes.json()) as Decision[];
  expect(drafts.map((d) => d.id)).toContain(dec1.id);
  expect(drafts.map((d) => d.id)).not.toContain(legacyId);
  const searchRes = await request.get(`${API}/projects/${projectId}/decisions?search=DEC-002`, {
    headers: owner,
  });
  const found = (await searchRes.json()) as Decision[];
  expect(found).toHaveLength(1);
  expect(found[0]!.decisionKey).toBe("DEC-002");

  // Authorization classes.
  const viewerGet = await request.get(`${API}/decisions/${dec1.id}`, { headers: viewer });
  expect(viewerGet.status()).toBe(200);
  const viewerPatch = await request.patch(`${API}/decisions/${dec1.id}`, {
    headers: viewer,
    data: { title: "Viewer edit", expectedVersion: 2 },
  });
  expect(viewerPatch.status()).toBe(403);
  const viewerCreate = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: viewer,
    data: { title: "Viewer decision" },
  });
  expect(viewerCreate.status()).toBe(403);
  const outsiderGet = await request.get(`${API}/decisions/${dec1.id}`, { headers: outsider });
  expect(outsiderGet.status()).toBe(404);
  const anonGet = await request.get(`${API}/decisions/${dec1.id}`);
  expect(anonGet.status()).toBe(401);
});

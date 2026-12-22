import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave G (3.8.21) — security hardening: the authz matrix across
 * every requirements route family. Owner/member full access; viewer
 * read-only (403 on all writes, reads allowed incl. structured export and
 * ASK agent search); outsider 404 everywhere (workspace isolation); anon
 * 401. Approval gate + optimistic concurrency are re-verified in passing.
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
  // Isolated context per signup: the shared fixture jar would otherwise
  // carry the previous account's session into the next sign-up (403).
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

test("requirements hardening: authz matrix (owner/viewer/outsider/anon)", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const ownerEmail = `req-h-owner-${stamp}@example.com`;
  const viewerEmail = `req-h-viewer-${stamp}@example.com`;
  const outsiderEmail = `req-h-out-${stamp}@example.com`;
  const wsName = `ReqH WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Req H Owner");
  await fillSettled(page.getByLabel(/email/i), ownerEmail);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Hardening Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Hardening Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const ownerCookies = await page.context().cookies("http://localhost:4000");
  const owner = {
    Cookie: ownerCookies.map((c) => `${c.name}=${c.value}`).join("; "),
  };

  // Workspace id via API list (owner sees own workspaces).
  const wsListRes = await request.get(`${API}/workspaces`, { headers: owner });
  expect(wsListRes.status()).toBe(200);
  const workspaces = (await wsListRes.json()) as Array<{ id: string; name: string }>;
  const workspaceId = workspaces.find((w) => w.name === wsName)!.id;

  // Viewer account + membership (role viewer), outsider account (no membership).
  const viewer = await signupViaApi("Req H Viewer", viewerEmail);
  const addRes = await request.post(`${API}/workspaces/${workspaceId}/members`, {
    headers: owner,
    data: { email: viewerEmail, role: "viewer" },
  });
  expect(addRes.status(), "add viewer member").toBe(201);
  const outsider = await signupViaApi("Req H Outsider", outsiderEmail);

  // Seed one requirement as owner.
  const seed = await request.post(`${API}/projects/${projectId}/requirements`, {
    headers: owner,
    data: {
      title: "Patient books an appointment",
      description: "The system shall let a patient book an appointment quickly.",
      reqType: "FUNCTIONAL",
    },
  });
  expect(seed.status()).toBe(201);
  const reqA = (await seed.json()) as { id: string; version: number };

  const read = async (h: { Cookie: string }) =>
    request.get(`${API}/requirements/${reqA.id}`, { headers: h });
  expect((await read(owner)).status()).toBe(200);
  expect((await read(viewer)).status()).toBe(200);
  expect((await read(outsider)).status()).toBe(404);
  expect((await request.get(`${API}/requirements/${reqA.id}`)).status()).toBe(401);

  // Writes: viewer 403, outsider 404.
  const createBody = {
    title: "Sneaky requirement",
    description: "Should never be created by a viewer.",
    reqType: "FUNCTIONAL",
  };
  expect(
    (
      await request.post(`${API}/projects/${projectId}/requirements`, {
        headers: viewer,
        data: createBody,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post(`${API}/projects/${projectId}/requirements`, {
        headers: outsider,
        data: createBody,
      })
    ).status(),
  ).toBe(404);

  const patchBody = { title: "Hijacked", expectedVersion: reqA.version };
  expect(
    (
      await request.patch(`${API}/requirements/${reqA.id}`, { headers: viewer, data: patchBody })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.patch(`${API}/requirements/${reqA.id}`, { headers: outsider, data: patchBody })
    ).status(),
  ).toBe(404);

  expect(
    (
      await request.post(`${API}/requirements/${reqA.id}/comments`, {
        headers: viewer,
        data: { body: "hi" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post(`${API}/requirements/${reqA.id}/comments`, {
        headers: outsider,
        data: { body: "hi" },
      })
    ).status(),
  ).toBe(404);

  expect(
    (
      await request.post(`${API}/requirements/${reqA.id}/reviews`, {
        headers: viewer,
        data: { action: "SUBMITTED" },
      })
    ).status(),
  ).toBe(403);

  expect(
    (
      await request.post(`${API}/projects/${projectId}/requirements/bulk-transition`, {
        headers: viewer,
        data: { items: [{ id: reqA.id, lifecycle: "SUBMITTED" }] },
      })
    ).status(),
  ).toBe(403);

  expect(
    (
      await request.post(`${API}/projects/${projectId}/requirements/branches`, {
        headers: viewer,
        data: { name: "viewer-branch" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post(`${API}/projects/${projectId}/requirements/branches`, {
        headers: outsider,
        data: { name: "outsider-branch" },
      })
    ).status(),
  ).toBe(404);

  // Agent tools: viewer may ASK-search (read) but not AGENT-create.
  const askSearch = await request.post(`${API}/projects/${projectId}/requirements/agent-tools`, {
    headers: viewer,
    data: { tool: "requirement.search", mode: "ASK", input: { query: "book" } },
  });
  expect(askSearch.status()).toBe(201); // POST default; ASK read tools work for viewers
  const agentCreate = await request.post(`${API}/projects/${projectId}/requirements/agent-tools`, {
    headers: viewer,
    data: {
      tool: "requirement.create_draft",
      mode: "AGENT",
      input: { title: "Viewer draft", description: "should be rejected" },
    },
  });
  expect(agentCreate.status()).toBe(403);

  // Export is read-only: viewer allowed; handoff creation is a write: viewer 403.
  const viewerExport = await request.post(`${API}/projects/${projectId}/requirements/export`, {
    headers: viewer,
    data: { format: "JSON" },
  });
  expect(viewerExport.status()).toBe(201);
  expect(
    (
      await request.post(`${API}/projects/${projectId}/requirements/handoff-documents`, {
        headers: viewer,
        data: { kind: "REQUIREMENTS_SPECIFICATION" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post(`${API}/projects/${projectId}/requirements/export`, {
        headers: outsider,
        data: { format: "JSON" },
      })
    ).status(),
  ).toBe(404);

  // Integration + baselines isolation.
  expect(
    (
      await request.get(`${API}/projects/${projectId}/requirements/integration`, {
        headers: viewer,
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.get(`${API}/projects/${projectId}/requirements/integration`, {
        headers: outsider,
      })
    ).status(),
  ).toBe(404);
  expect(
    (
      await request.get(`${API}/projects/${projectId}/requirements/baselines`, {
        headers: outsider,
      })
    ).status(),
  ).toBe(404);

  // Approval gate + optimistic concurrency still enforced for the owner.
  const gateRes = await request.patch(`${API}/requirements/${reqA.id}`, {
    headers: owner,
    data: { expectedVersion: reqA.version, lifecycle: "APPROVED" },
  });
  // Direct DRAFT -> APPROVED is an illegal transition (400); gate proper is
  // covered in the governance spec — here we assert the stale-version 409.
  expect(gateRes.status()).toBe(400);
  const stale = await request.patch(`${API}/requirements/${reqA.id}`, {
    headers: owner,
    data: { expectedVersion: reqA.version + 5, title: "Stale write" },
  });
  expect(stale.status()).toBe(409);
});

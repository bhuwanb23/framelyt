import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.12 (Wave L) — change request management: create with
 * CHG key sequencing + frozen operations/impact shapes, same-project
 * entity validation, version-checked revision, guarded lifecycle
 * transitions with separation of duties, tracking independent of
 * application, authz classes, changes panel UI.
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

interface ChangeRequest {
  id: string;
  changeKey: string | null;
  title: string;
  status: string;
  version: number;
  reviewerId: string | null;
  operations: Array<{ kind: string; targetEntityId: string | null; summary: string }>;
  impactAssessment: { summary: string; riskLevel: string | null } | null;
  expectedVersions: Record<string, number>;
}

test("change requests: lifecycle, SoD, revision, shapes, UI", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-l-${stamp}@example.com`;
  const wsName = `DecL WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision L User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Changes Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Changes Project").first()).toBeVisible({ timeout: 15_000 });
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
  const reviewer = await signupViaApi("Decision L Reviewer", `dec-l-reviewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-l-reviewer-${stamp}@example.com`, role: "member" },
      })
    ).status(),
  ).toBe(201);
  const reviewerId = (
    (await (await request.get(`${API}/auth/get-session`, { headers: reviewer })).json()) as {
      user: { id: string };
    }
  ).user.id;
  const viewer = await signupViaApi("Decision L Viewer", `dec-l-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-l-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Decision L Outsider", `dec-l-out-${stamp}@example.com`);

  const decRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: { title: "Remove WhatsApp from MVP", question: "Ship WhatsApp?", choice: "Defer" },
  });
  expect(decRes.status()).toBe(201);
  const decisionId = ((await decRes.json()) as { id: string }).id;
  const goalRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: { type: "GOAL", title: "Launch MVP", payload: { outcome: "MVP launched" } },
  });
  expect(goalRes.status()).toBe(201);
  const goalId = ((await goalRes.json()) as { id: string }).id;

  const pj2 = (await (
    await request.post(`${API}/workspaces/${workspaceId}/projects`, {
      headers: owner,
      data: { name: `Foreign L ${stamp}` },
    })
  ).json()) as { id: string };
  const foreignGoal = (await (
    await request.post(`${API}/projects/${pj2.id}/entities`, {
      headers: owner,
      data: { type: "GOAL", title: "Foreign", payload: { outcome: "Nope" } },
    })
  ).json()) as { id: string };

  // Foreign target entity rejected.
  const bad = await request.post(`${API}/projects/${projectId}/change-requests`, {
    headers: owner,
    data: { title: "Bad scope", reason: "test", targetEntityIds: [foreignGoal.id] },
  });
  expect(bad.status()).toBe(400);

  // Create with frozen operations/expectedVersions shapes.
  const createRes = await request.post(`${API}/projects/${projectId}/change-requests`, {
    headers: owner,
    data: {
      title: "Remove WhatsApp integration from MVP",
      reason: "Template approval lead time is unknown.",
      initiatingDecisionId: decisionId,
      reviewerId,
      targetEntityIds: [goalId],
      operations: [
        { kind: "REMOVE_SCOPE", targetEntityId: goalId, summary: "Drop WhatsApp from MVP scope" },
      ],
      expectedVersions: { [goalId]: 1 },
    },
  });
  expect(createRes.status()).toBe(201);
  const cr = (await createRes.json()) as ChangeRequest;
  expect(cr.changeKey).toBe("CHG-001");
  expect(cr.status).toBe("DRAFT");
  expect(cr.operations[0]!.kind).toBe("REMOVE_SCOPE");
  expect(cr.expectedVersions[goalId]).toBe(1);

  // Invalid jump DRAFT → APPROVED.
  const badJump = await request.post(`${API}/change-requests/${cr.id}/transition`, {
    headers: owner,
    data: { action: "APPROVED", expectedVersion: cr.version },
  });
  expect(badJump.status()).toBe(400);

  // Revise in DRAFT; stale version conflicts.
  const patched = (await (
    await request.patch(`${API}/change-requests/${cr.id}`, {
      headers: owner,
      data: { reason: "Template approval lead time is unknown (revised).", expectedVersion: 1 },
    })
  ).json()) as ChangeRequest;
  expect(patched.version).toBe(2);
  const stale = await request.patch(`${API}/change-requests/${cr.id}`, {
    headers: owner,
    data: { reason: "stale write", expectedVersion: 1 },
  });
  expect(stale.status()).toBe(409);

  const transition = (action: string, version: number, headers: Hdrs = owner) =>
    request.post(`${API}/change-requests/${cr.id}/transition`, {
      headers,
      data: { action, expectedVersion: version },
    });
  const step = async (action: string, version: number, headers?: Hdrs): Promise<ChangeRequest> =>
    (await (await transition(action, version, headers)).json()) as ChangeRequest;

  let cur = await step("SUBMITTED", 2);
  cur = await step("ANALYZING", cur.version);
  // Impact assessment recorded while analyzing (shape frozen in 3.11.1).
  const withImpact = (await (
    await request.patch(`${API}/change-requests/${cr.id}`, {
      headers: owner,
      data: {
        impactAssessment: {
          summary: "Scope shrinks; launch moves up by days.",
          affectedEntityIds: [goalId],
          riskLevel: "LOW",
        },
        expectedVersion: cur.version,
      },
    })
  ).json()) as ChangeRequest;
  expect(withImpact.impactAssessment?.riskLevel).toBe("LOW");
  cur = await step("READY_FOR_REVIEW", withImpact.version);

  // Requester cannot self-approve (reviewer-only guard fires first: 403);
  // assigned reviewer can.
  expect((await transition("APPROVED", cur.version, owner)).status()).toBe(403);
  cur = await step("APPROVED", cur.version, reviewer);
  expect(cur.status).toBe("APPROVED");
  cur = await step("APPLYING", cur.version);
  cur = await step("APPLIED", cur.version);
  expect((await transition("CANCELLED", cur.version)).status()).toBe(400);

  // Viewer cannot create; outsider cannot list.
  const viewerCreate = await request.post(`${API}/projects/${projectId}/change-requests`, {
    headers: viewer,
    data: { title: "Viewer attempt", reason: "nope" },
  });
  expect(viewerCreate.status()).toBe(403);
  const outsiderList = await request.get(`${API}/projects/${projectId}/change-requests`, {
    headers: outsider,
  });
  expect(outsiderList.status()).toBe(404);

  // UI: panel lists CHG-001 and can create a draft.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.getByLabel("Change requests", { exact: true });
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/CHG-001 · Remove WhatsApp/)).toBeVisible({ timeout: 20_000 });
  await fillSettled(panel.getByLabel("Change request title", { exact: true }), "UI drafted change");
  await fillSettled(panel.getByLabel("Change request reason", { exact: true }), "From the panel");
  await panel
    .getByRole("button", { name: "Create change request", exact: true })
    .click({ timeout: 20_000 });
  await expect(panel.getByText(/CHG-002 · UI drafted change/)).toBeVisible({ timeout: 20_000 });
});

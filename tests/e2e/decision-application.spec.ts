import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.17 (Wave E2) — safe application: executors via domain
 * services (requirement scope-remove, decision creation, flag-only),
 * idempotent replay (exactly-once-in-effect), stale-version abort,
 * PARTIALLY_APPLIED with retry checkpoint semantics, authz, UI.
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

interface Application {
  id: string;
  status: string;
  checkpointIndex: number;
  results: Array<{
    operationIndex: number;
    kind: string;
    status: string;
    appliedVersion: number | null;
  }>;
}
interface CrView {
  id: string;
  status: string;
  version: number;
}

test("application: success, idempotent replay, stale abort, partial + retry, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-e2-${stamp}@example.com`;
  const wsName = `DecE2 WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Application E2 User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Application Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Application Project").first()).toBeVisible({ timeout: 15_000 });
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

  const reviewer = await signupViaApi(
    "Application Reviewer",
    `dec-e2-reviewer-${stamp}@example.com`,
  );
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-e2-reviewer-${stamp}@example.com`, role: "member" },
      })
    ).status(),
  ).toBe(201);
  const reviewerId = (
    (await (await request.get(`${API}/auth/get-session`, { headers: reviewer })).json()) as {
      user: { id: string };
    }
  ).user.id;
  const viewer = await signupViaApi("Application Viewer", `dec-e2-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-e2-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);

  const mkRequirement = async (title: string) => {
    const res = await request.post(`${API}/projects/${projectId}/entities`, {
      headers: owner,
      data: { type: "REQUIREMENT", title, payload: { statement: `${title} statement` } },
    });
    expect(res.status(), title).toBe(201);
    return (await res.json()) as { id: string; version: number };
  };
  const mkGoal = async (title: string) => {
    const res = await request.post(`${API}/projects/${projectId}/entities`, {
      headers: owner,
      data: { type: "GOAL", title, payload: { outcome: `${title} outcome` } },
    });
    expect(res.status(), title).toBe(201);
    return (await res.json()) as { id: string; version: number };
  };
  const mkCr = async (body: Record<string, unknown>) => {
    const res = await request.post(`${API}/projects/${projectId}/change-requests`, {
      headers: owner,
      data: { reviewerId, ...body },
    });
    expect(res.status(), `create CR ${JSON.stringify(body.title)}`).toBe(201);
    return (await res.json()) as CrView;
  };
  const approve = async (cr: CrView) => {
    // Walk DRAFT -> SUBMITTED -> ANALYZING -> READY_FOR_REVIEW as owner,
    // then reviewer approves via the dedicated endpoint.
    let current = cr;
    for (const action of ["SUBMITTED", "ANALYZING", "READY_FOR_REVIEW"]) {
      const hop = await request.post(`${API}/change-requests/${cr.id}/transition`, {
        headers: owner,
        data: { action, expectedVersion: current.version },
      });
      expect(hop.status(), `transition ${action}`).toBe(201);
      current = (await hop.json()) as CrView;
    }
    const res = await request.post(`${API}/change-requests/${cr.id}/approve`, {
      headers: reviewer,
      data: { expectedVersion: current.version },
    });
    expect(res.status(), "approve").toBe(201);
    return (await res.json()) as CrView;
  };

  // ── Fixture 1: SUCCESS ──────────────────────────────────────────
  const req1 = await mkRequirement("WhatsApp opt-in flow");
  const goal1 = await mkGoal("Launch MVP");
  const cr1 = await mkCr({
    title: "Drop WhatsApp from Phase 2",
    reason: "Vendor pricing changed",
    operations: [
      {
        kind: "SCOPE_REMOVE",
        targetEntityId: req1.id,
        summary: "Move WhatsApp requirement out of scope",
      },
      { kind: "REVIEW_FLAG", targetEntityId: goal1.id, summary: "Review goal after scope change" },
      {
        kind: "CREATE_DECISION",
        targetEntityId: null,
        summary: "Record superseding decision: no WhatsApp in Phase 2",
      },
    ],
    expectedVersions: { [req1.id]: req1.version },
  });
  await approve(cr1);

  // Requester cannot apply own change (SoD).
  expect(
    (
      await request.post(`${API}/change-requests/${cr1.id}/apply`, {
        headers: owner,
        data: { idempotencyKey: `sod-${stamp}` },
      })
    ).status(),
  ).toBe(400);

  const applyRes = await request.post(`${API}/change-requests/${cr1.id}/apply`, {
    headers: reviewer,
    data: { idempotencyKey: `e2-success-${stamp}` },
  });
  expect(applyRes.status()).toBe(201);
  const app1 = (await applyRes.json()) as Application;
  expect(app1.status).toBe("SUCCEEDED");
  expect(app1.results.map((r) => r.status)).toEqual(["APPLIED", "SKIPPED_FLAGGED", "APPLIED"]);

  const req1After = (await (
    await request.get(`${API}/requirements/${req1.id}`, { headers: owner })
  ).json()) as { version: number; payload?: { scope?: string } };
  expect(req1After.version).toBe(req1.version + 1);

  const cr1After = (await (
    await request.get(`${API}/change-requests/${cr1.id}`, { headers: owner })
  ).json()) as CrView;
  expect(cr1After.status).toBe("APPLIED");

  // Idempotent replay: same key returns same application; no re-apply.
  const replay = (await (
    await request.post(`${API}/change-requests/${cr1.id}/apply`, {
      headers: reviewer,
      data: { idempotencyKey: `e2-success-${stamp}` },
    })
  ).json()) as Application;
  expect(replay.id).toBe(app1.id);
  const req1Replay = (await (
    await request.get(`${API}/requirements/${req1.id}`, { headers: owner })
  ).json()) as { version: number };
  expect(req1Replay.version).toBe(req1After.version);

  // ── Fixture 2: STALE ABORT ─────────────────────────────────────
  const req2 = await mkRequirement("Stale-prone requirement");
  const cr2 = await mkCr({
    title: "Reprioritize stale-prone requirement",
    reason: "Priority change",
    operations: [
      {
        kind: "UPDATE",
        targetEntityId: req2.id,
        summary: "Set priority COULD",
        payload: { set: { priority: "COULD" } },
      },
    ],
    expectedVersions: { [req2.id]: req2.version },
  });
  // Bump the requirement version after stamping.
  const bump = await request.patch(`${API}/requirements/${req2.id}`, {
    headers: owner,
    data: { title: "Stale-prone requirement renamed", expectedVersion: req2.version },
  });
  expect(bump.status()).toBe(200);
  await approve(cr2);
  const staleRes = await request.post(`${API}/change-requests/${cr2.id}/apply`, {
    headers: reviewer,
    data: { idempotencyKey: `e2-stale-${stamp}` },
  });
  expect(staleRes.status()).toBe(201);
  const app2 = (await staleRes.json()) as Application;
  expect(app2.status).toBe("ABORTED_STALE");
  expect(app2.results[0]!.status).toBe("STALE_ABORT");
  const cr2After = (await (
    await request.get(`${API}/change-requests/${cr2.id}`, { headers: owner })
  ).json()) as CrView;
  expect(cr2After.status).toBe("FAILED");

  // ── Fixture 3: PARTIALLY_APPLIED + RETRY checkpoints ───────────
  const req3 = await mkRequirement("Partial requirement");
  const goal3 = await mkGoal("Partial goal");
  const cr3 = await mkCr({
    title: "Partial application fixture",
    reason: "One op cannot execute",
    operations: [
      {
        kind: "SCOPE_REMOVE",
        targetEntityId: req3.id,
        summary: "Scope-remove partial requirement",
      },
      {
        kind: "UPDATE",
        targetEntityId: goal3.id,
        summary: "Unsupported executor for GOAL updates",
      },
    ],
    expectedVersions: { [req3.id]: req3.version },
  });
  await approve(cr3);
  const partRes = await request.post(`${API}/change-requests/${cr3.id}/apply`, {
    headers: reviewer,
    data: { idempotencyKey: `e2-partial-${stamp}` },
  });
  expect(partRes.status()).toBe(201);
  const app3 = (await partRes.json()) as Application;
  expect(app3.status).toBe("PARTIALLY_APPLIED");
  const req3After = (await (
    await request.get(`${API}/requirements/${req3.id}`, { headers: owner })
  ).json()) as { version: number };
  expect(req3After.version).toBe(req3.version + 1);
  const cr3Mid = (await (
    await request.get(`${API}/change-requests/${cr3.id}`, { headers: owner })
  ).json()) as CrView;
  expect(cr3Mid.status).toBe("APPLYING");

  const retryRes = await request.post(`${API}/change-applications/${app3.id}/retry`, {
    headers: reviewer,
    data: { idempotencyKey: `e2-partial-retry-${stamp}` },
  });
  expect(retryRes.status()).toBe(201);
  const app3Retry = (await retryRes.json()) as Application;
  expect(app3Retry.status).toBe("PARTIALLY_APPLIED");
  const req3Retry = (await (
    await request.get(`${API}/requirements/${req3.id}`, { headers: owner })
  ).json()) as { version: number };
  expect(req3Retry.version).toBe(req3After.version); // applied op NOT re-applied

  // Viewer cannot apply.
  expect(
    (
      await request.post(`${API}/change-requests/${cr3.id}/apply`, {
        headers: viewer,
        data: { idempotencyKey: `e2-viewer-${stamp}` },
      })
    ).status(),
  ).toBe(403);

  // UI: application block renders.
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.locator('section[aria-label="Change requests"]');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await panel
    .getByRole("button", { name: "Application", exact: true })
    .first()
    .click({ timeout: 20_000 });
  await expect(panel.getByText(/Application —/).first()).toBeVisible({ timeout: 30_000 });
});

import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.16 (Wave D) — AI proposal generation: model drafts
 * operations, server validates targets same-project, stamps
 * expectedVersions, flags APPROVED-decision targets protected,
 * persists onto the draft CR only (409 outside working states),
 * authz classes, operations review in the changes panel UI.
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

interface ProposalOp {
  kind: string;
  targetEntityId: string | null;
  summary: string;
  payload?: Record<string, unknown>;
}
interface ProposalResult {
  operations: ProposalOp[];
  droppedTargetIds: string[];
  protectedTargetIds: string[];
  changeRequest: {
    id: string;
    operations: ProposalOp[];
    expectedVersions: Record<string, number>;
    version: number;
  };
}

test("proposal generation: validation, version stamps, protected flags, authz, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-d-${stamp}@example.com`;
  const wsName = `DecD WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Proposal D User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Proposal Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Proposal Project").first()).toBeVisible({ timeout: 15_000 });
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

  const reviewer = await signupViaApi("Proposal Reviewer", `dec-d-reviewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-d-reviewer-${stamp}@example.com`, role: "member" },
      })
    ).status(),
  ).toBe(201);
  const viewer = await signupViaApi("Proposal Viewer", `dec-d-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-d-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Proposal Outsider", `dec-d-out-${stamp}@example.com`);

  // APPROVED decision (created first so the fake matcher picks it).
  const decRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: { title: "Launch WhatsApp notifications", question: "Ship WhatsApp?", choice: "Phase 2" },
  });
  expect(decRes.status()).toBe(201);
  const dec = (await decRes.json()) as { id: string; version: number };
  let v = dec.version;
  for (const action of ["PROPOSED", "IN_REVIEW"]) {
    const res = await request.post(`${API}/decisions/${dec.id}/lifecycle`, {
      headers: owner,
      data: { action, expectedVersion: v },
    });
    expect(res.status(), `lifecycle ${action}`).toBe(201);
    v = ((await res.json()) as { version: number }).version;
  }
  const approveRes = await request.post(`${API}/decisions/${dec.id}/lifecycle`, {
    headers: reviewer,
    data: { action: "APPROVED", expectedVersion: v },
  });
  expect(approveRes.status()).toBe(201);

  const reqRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "REQUIREMENT",
      title: "WhatsApp opt-in flow",
      payload: { statement: "Users opt in to WhatsApp messages" },
    },
  });
  expect(reqRes.status()).toBe(201);
  const requirementId = ((await reqRes.json()) as { id: string }).id;
  const taskRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "TASK",
      title: "Build WhatsApp sender",
      payload: { description: "Sender service for WhatsApp templates" },
    },
  });
  expect(taskRes.status()).toBe(201);
  const taskId = ((await taskRes.json()) as { id: string }).id;

  const crRes = await request.post(`${API}/projects/${projectId}/change-requests`, {
    headers: owner,
    data: {
      title: "Drop WhatsApp from Phase 2",
      reason: "Vendor pricing changed; remove WhatsApp integration from MVP scope",
    },
  });
  expect(crRes.status()).toBe(201);
  const cr = (await crRes.json()) as { id: string; version: number };

  // Generate: server validates + stamps + flags.
  const genRes = await request.post(`${API}/change-requests/${cr.id}/generate-operations`, {
    headers: owner,
    data: { goal: "Remove WhatsApp integration from the MVP scope" },
  });
  expect(genRes.status()).toBe(201);
  const result = (await genRes.json()) as ProposalResult;
  expect(result.operations.length).toBeGreaterThanOrEqual(1);
  const projectIds = new Set([dec.id, requirementId, taskId]);
  expect(
    result.operations.every((o) => o.targetEntityId === null || projectIds.has(o.targetEntityId)),
  ).toBe(true);
  for (const op of result.operations) {
    if (op.targetEntityId) {
      expect(typeof result.changeRequest.expectedVersions[op.targetEntityId]).toBe("number");
    }
  }
  const decOp = result.operations.find((o) => o.targetEntityId === dec.id);
  expect(decOp, "fake matcher targets the APPROVED decision").toBeTruthy();
  expect(decOp!.payload?.requiresApproval).toBe(true);
  expect(decOp!.payload?.protectedTarget).toBe(true);
  expect(result.protectedTargetIds).toContain(dec.id);
  expect(result.changeRequest.operations.length).toBe(result.operations.length);

  // Persisted on the CR.
  const crAfter = (await (
    await request.get(`${API}/change-requests/${cr.id}`, { headers: owner })
  ).json()) as { operations: ProposalOp[]; version: number };
  expect(crAfter.operations.length).toBe(result.operations.length);
  expect(crAfter.version).toBeGreaterThan(cr.version);

  // Authz: viewer 403, outsider 404.
  expect(
    (
      await request.post(`${API}/change-requests/${cr.id}/generate-operations`, {
        headers: viewer,
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post(`${API}/change-requests/${cr.id}/generate-operations`, {
        headers: outsider,
        data: {},
      })
    ).status(),
  ).toBe(404);

  // UI: generate button + review block (while still DRAFT).
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.locator('section[aria-label="Change requests"]');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await panel
    .getByRole("button", { name: "Generate operations" })
    .first()
    .click({ timeout: 20_000 });
  await expect(panel.getByText(/AI proposal —/).first()).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByText(/requires approval/).first()).toBeVisible({ timeout: 20_000 });

  // Outside working states generation is refused (409).
  const crNow = (await (
    await request.get(`${API}/change-requests/${cr.id}`, { headers: owner })
  ).json()) as { version: number };
  const transRes = await request.post(`${API}/change-requests/${cr.id}/transition`, {
    headers: owner,
    data: { action: "SUBMITTED", expectedVersion: crNow.version },
  });
  expect(transRes.status()).toBe(201);
  expect(
    (
      await request.post(`${API}/change-requests/${cr.id}/generate-operations`, {
        headers: owner,
        data: {},
      })
    ).status(),
  ).toBe(409);
});

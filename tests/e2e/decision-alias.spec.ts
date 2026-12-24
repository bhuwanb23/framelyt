import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.22 (Wave J) — blueprint API aliases + cross-studio
 * references: /projects/:id/changes and /changes/:id/* delegate
 * 1:1 to canonical services (alias-created CR is readable and
 * actionable through canonical routes and vice versa), and the
 * shared LinkedDecisions panel surfaces decision references inside
 * the Requirements studio.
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

interface CrView {
  id: string;
  status: string;
  version: number;
}

test("aliases delegate 1:1 + cross-studio linked decisions", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-alias-${stamp}@example.com`;
  const wsName = `DecAlias WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Alias User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Alias Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Alias Project").first()).toBeVisible({ timeout: 15_000 });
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

  const reviewer = await signupViaApi("Alias Reviewer", `dec-alias-rev-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-alias-rev-${stamp}@example.com`, role: "member" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Alias Outsider", `dec-alias-out-${stamp}@example.com`);

  const mkRequirement = async (title: string) => {
    const res = await request.post(`${API}/projects/${projectId}/entities`, {
      headers: owner,
      data: { type: "REQUIREMENT", title, payload: { statement: `${title} statement` } },
    });
    expect(res.status(), title).toBe(201);
    return (await res.json()) as { id: string; version: number };
  };
  const freshCr = async (id: string) =>
    (await (
      await request.get(`${API}/change-requests/${id}`, { headers: owner })
    ).json()) as CrView;

  const req = await mkRequirement("WhatsApp opt-in flow");
  const decRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: { title: "Ship WhatsApp MVP", question: "Ship WhatsApp?", choice: "Yes" },
  });
  expect(decRes.status(), "create decision").toBe(201);
  const decision = (await decRes.json()) as { id: string };
  const linkRes = await request.post(`${API}/entities/${req.id}/relationships`, {
    headers: owner,
    data: { targetId: decision.id, type: "RELATES_TO" },
  });
  expect(linkRes.status(), "link requirement->decision").toBe(201);

  // Alias create → canonical read equivalence.
  const aliasCreate = await request.post(`${API}/projects/${projectId}/changes`, {
    headers: owner,
    data: {
      title: "Alias: drop WhatsApp from scope",
      reason: "Blueprint alias proof",
      reviewerId: (
        await (await request.get(`${API}/auth/get-session`, { headers: reviewer })).json()
      )?.user?.id,
      targetEntityIds: [req.id],
      operations: [{ kind: "SCOPE_REMOVE", targetEntityId: req.id, summary: "Remove from scope" }],
      expectedVersions: { [req.id]: req.version },
    },
  });
  expect(aliasCreate.status(), "alias create").toBe(201);
  const cr = (await aliasCreate.json()) as CrView;
  expect(cr.status).toBe("DRAFT");

  const viaAlias = (await (
    await request.get(`${API}/changes/${cr.id}`, { headers: owner })
  ).json()) as CrView;
  expect(viaAlias.id).toBe(cr.id);
  expect(viaAlias.status).toBe("DRAFT");

  // Alias analyze freezes impact readable via canonical route.
  const aliasAnalyze = await request.post(`${API}/changes/${cr.id}/analyze`, {
    headers: owner,
    data: {},
  });
  expect(aliasAnalyze.status(), "alias analyze").toBe(201);
  const canonicalReport = await request.get(`${API}/change-requests/${cr.id}/impact-report`, {
    headers: owner,
  });
  expect(canonicalReport.status(), "canonical impact-report").toBe(200);

  // Alias simulate on a second draft CR.
  const cr2Res = await request.post(`${API}/projects/${projectId}/change-requests`, {
    headers: owner,
    data: { title: "Simulate me", reason: "alias simulate proof", targetEntityIds: [req.id] },
  });
  expect(cr2Res.status(), "canonical CR2").toBe(201);
  const cr2 = (await cr2Res.json()) as CrView;
  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers: owner,
    data: { title: "Alias roadmap" },
  });
  expect(roadmapRes.status(), "create roadmap").toBe(201);
  const roadmap = (await roadmapRes.json()) as { id: string };
  const simRes = await request.post(`${API}/changes/${cr2.id}/simulate`, {
    headers: owner,
    data: { roadmapId: roadmap.id, kind: "DELAY" },
  });
  expect(simRes.status(), "alias simulate").toBe(201);

  // Alias submit → walk to READY_FOR_REVIEW → alias approve → alias apply.
  const submitRes = await request.post(`${API}/changes/${cr.id}/submit`, {
    headers: owner,
    data: { expectedVersion: (await freshCr(cr.id)).version },
  });
  expect(submitRes.status(), "alias submit").toBe(201);
  expect(((await submitRes.json()) as CrView).status).toBe("SUBMITTED");

  for (const action of ["ANALYZING", "READY_FOR_REVIEW"]) {
    const hop = await request.post(`${API}/change-requests/${cr.id}/transition`, {
      headers: owner,
      data: { action, expectedVersion: (await freshCr(cr.id)).version },
    });
    expect(hop.status(), `transition ${action}`).toBe(201);
  }

  const approveRes = await request.post(`${API}/changes/${cr.id}/approve`, {
    headers: reviewer,
    data: { expectedVersion: (await freshCr(cr.id)).version },
  });
  expect(approveRes.status(), "alias approve").toBe(201);
  expect(((await approveRes.json()) as CrView).status).toBe("APPROVED");

  const applyRes = await request.post(`${API}/changes/${cr.id}/apply`, {
    headers: reviewer,
    data: { idempotencyKey: `alias-apply-${stamp}` },
  });
  expect(applyRes.status(), "alias apply").toBe(201);
  const app = (await applyRes.json()) as { status: string };
  expect(app.status).toBe("SUCCEEDED");

  // Canonical application list sees the alias-applied run.
  const apps = (await (
    await request.get(`${API}/change-requests/${cr.id}/applications`, { headers: owner })
  ).json()) as Array<{ status: string }>;
  expect(apps.some((a) => a.status === "SUCCEEDED")).toBe(true);

  // Outsider denied on alias routes too.
  expect(
    (await request.get(`${API}/changes/${cr.id}`, { headers: outsider })).status(),
    "outsider alias get 404",
  ).toBe(404);

  // Cross-studio UI: Requirements studio shows the linked decision.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Requirements", exact: true })
    .click({ timeout: 20_000 });
  const linked = page.getByLabel("Linked decisions");
  await expect(linked).toBeVisible({ timeout: 20_000 });
  const row = page
    .getByLabel("Requirement list")
    .getByRole("button", { name: /WhatsApp opt-in flow/ })
    .first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  for (let attempt = 0; attempt < 4; attempt++) {
    await row.click({ timeout: 20_000 });
    try {
      await expect(linked.getByText(/Ship WhatsApp MVP/)).toBeVisible({ timeout: 5_000 });
      break;
    } catch {
      // Selection may need another pass.
    }
  }
  await expect(linked.getByText(/Ship WhatsApp MVP/)).toBeVisible({ timeout: 20_000 });
});

import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.19 (Wave G) — conflict, drift & staleness intelligence:
 * deterministic detectors seed a review queue. Contradictory
 * approvals (two APPROVED decisions excluding each other), active
 * task on a superseded decision, excluded requirement in a roadmap,
 * and stale requirement references are all detected WITHOUT any
 * artifact being rewritten. Resolve is sticky across rescans.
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

interface DecisionView {
  id: string;
  title: string;
  version: number;
}
interface Finding {
  id: string;
  kind: string;
  status: string;
  summary: string;
}

test("drift: four detectors, sticky resolve, authz, no rewrites, UI", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-drift-${stamp}@example.com`;
  const wsName = `DecDrift WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Drift User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Drift Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Drift Project").first()).toBeVisible({ timeout: 15_000 });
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

  const reviewer = await signupViaApi("Drift Reviewer", `dec-drift-rev-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-drift-rev-${stamp}@example.com`, role: "member" },
      })
    ).status(),
  ).toBe(201);
  const viewer = await signupViaApi("Drift Viewer", `dec-drift-view-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-drift-view-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Drift Outsider", `dec-drift-out-${stamp}@example.com`);

  const mkDecision = async (title: string) => {
    const res = await request.post(`${API}/projects/${projectId}/decisions`, {
      headers: owner,
      data: { title, question: `Question for ${title}?`, choice: "Yes" },
    });
    expect(res.status(), `create ${title}`).toBe(201);
    return (await res.json()) as DecisionView;
  };
  const transition = async (headers: Hdrs, id: string, action: string) => {
    const current = (await (
      await request.get(`${API}/decisions/${id}`, { headers: owner })
    ).json()) as DecisionView;
    const res = await request.post(`${API}/decisions/${id}/lifecycle`, {
      headers,
      data: { action, expectedVersion: current.version },
    });
    expect(res.status(), `transition ${action}`).toBe(201);
    return (await res.json()) as DecisionView;
  };
  const approve = async (d: DecisionView) => {
    await transition(owner, d.id, "PROPOSED");
    await transition(owner, d.id, "IN_REVIEW");
    await transition(reviewer, d.id, "APPROVED");
  };
  const link = async (sourceId: string, targetId: string, type: string) => {
    const res = await request.post(`${API}/entities/${sourceId}/relationships`, {
      headers: owner,
      data: { targetId, type },
    });
    expect(res.status(), `link ${type}`).toBe(201);
  };
  const scan = async () => {
    const res = await request.post(`${API}/projects/${projectId}/drift/scan`, {
      headers: owner,
    });
    expect(res.status(), "scan").toBe(201);
    return (await res.json()) as { created: number; findings: Finding[] };
  };

  // Two approved decisions that exclude each other.
  const a = await mkDecision("Ship on WhatsApp");
  const b = await mkDecision("Never use WhatsApp");
  await approve(a);
  await approve(b);
  await link(a.id, b.id, "EXCLUDES");

  const scan1 = await scan();
  expect(scan1.findings.some((f) => f.kind === "CONTRADICTORY_APPROVALS")).toBe(true);

  // Supersede A; seed task + stale requirement + roadmap inclusion.
  await transition(owner, a.id, "SUPERSEDED");

  const taskRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "TASK",
      title: "WhatsApp gateway setup",
      payload: { description: "Set up the WhatsApp gateway" },
    },
  });
  expect(taskRes.status(), "create task").toBe(201);
  const task = (await taskRes.json()) as { id: string };
  await link(task.id, a.id, "RELATES_TO");

  const reqRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "REQUIREMENT",
      title: "WhatsApp opt-in flow",
      payload: { statement: "Users opt in on WhatsApp", scope: "OUT_OF_SCOPE" },
    },
  });
  expect(reqRes.status(), "create requirement").toBe(201);
  const req = (await reqRes.json()) as { id: string };
  await link(req.id, a.id, "REFERENCES");

  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers: owner,
    data: { title: "Phase 2 roadmap" },
  });
  expect(roadmapRes.status(), "create roadmap").toBe(201);
  const roadmap = (await roadmapRes.json()) as { id: string };
  const itemRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers: owner,
    data: {
      type: "ROADMAP_ITEM",
      title: "Phase 2 messaging item",
      payload: { roadmapId: roadmap.id, itemType: "FEATURE" },
    },
  });
  expect(itemRes.status(), "create roadmap item").toBe(201);
  const item = (await itemRes.json()) as { id: string };
  const itemLink = await request.post(`${API}/roadmap-items/${item.id}/links`, {
    headers: owner,
    data: { targetId: req.id, linkType: "IMPLEMENTS" },
  });
  expect(itemLink.status(), "roadmap item link").toBe(201);

  const scan2 = await scan();
  const kinds = new Set(scan2.findings.map((f) => f.kind));
  expect(kinds.has("ACTIVE_TASK_ON_SUPERSEDED")).toBe(true);
  expect(kinds.has("STALE_REFERENCE")).toBe(true);
  expect(kinds.has("EXCLUDED_ITEM_IN_ROADMAP")).toBe(true);

  // Detection rewrote nothing: task title/status payload intact.
  const taskAfter = (await (
    await request.get(`${API}/entities/${task.id}`, { headers: owner })
  ).json()) as { title: string; status: string };
  expect(taskAfter.title).toBe("WhatsApp gateway setup");
  expect(taskAfter.status).not.toBe("ARCHIVED");

  // Resolve is sticky: rescan neither duplicates nor resurrects.
  const taskFinding = scan2.findings.find((f) => f.kind === "ACTIVE_TASK_ON_SUPERSEDED")!;
  const resolved = await request.post(`${API}/drift-findings/${taskFinding.id}/resolve`, {
    headers: owner,
  });
  expect(resolved.status(), "resolve").toBe(201);
  expect(((await resolved.json()) as Finding).status).toBe("RESOLVED");

  const scan3 = await scan();
  expect(scan3.findings.length).toBe(scan2.findings.length);
  expect(scan3.findings.find((f) => f.id === taskFinding.id)?.status).toBe("RESOLVED");

  // Viewer cannot triage; outsider sees nothing (404).
  expect(
    (
      await request.post(`${API}/drift-findings/${scan3.findings[0]!.id}/resolve`, {
        headers: viewer,
      })
    ).status(),
    "viewer resolve forbidden",
  ).toBe(403);
  expect(
    (
      await request.get(`${API}/projects/${projectId}/drift-findings`, { headers: outsider })
    ).status(),
    "outsider list 404",
  ).toBe(404);

  // UI: panel lists the contradiction and lets members resolve.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.getByLabel("Drift findings");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/Contradictory approvals/)).toBeVisible({ timeout: 20_000 });
});

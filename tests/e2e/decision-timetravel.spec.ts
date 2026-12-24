import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.18 (Wave F) — product time travel: reconstruction from
 * recorded revisions only (exact hit), explicit gaps beyond the
 * latest record, Wave A diff between records, restore-as-draft
 * proposal (never rewrites canonical state), authz, and UI.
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
interface Reconstruction {
  decisionId: string;
  requestedVersion: number | null;
  resolvedVersion: number;
  exact: boolean;
  snapshot: Record<string, unknown>;
  gaps: string[];
  availableVersions: number[];
}
interface DiffView {
  materiality: string;
  fieldChanges: Array<{ field: string; kind: string }>;
}
interface CrView {
  id: string;
  status: string;
  changeKey?: string | null;
}

test("time travel: reconstruct, gaps, diff, restore-as-draft, authz, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-tt-${stamp}@example.com`;
  const wsName = `DecTT WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Time Travel User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Time Travel Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Time Travel Project").first()).toBeVisible({ timeout: 15_000 });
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

  const viewer = await signupViaApi("Time Travel Viewer", `dec-tt-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-tt-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Time Travel Outsider", `dec-tt-out-${stamp}@example.com`);

  // Decision with three recorded revisions (create + two edits).
  const created = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: { title: "Original title", question: "Ship WhatsApp?", choice: "Yes" },
  });
  expect(created.status(), "create decision").toBe(201);
  const decision = (await created.json()) as DecisionView;

  const patch1 = await request.patch(`${API}/decisions/${decision.id}`, {
    headers: owner,
    data: { title: "Revised title", expectedVersion: decision.version },
  });
  expect(patch1.status(), "patch 1").toBe(200);
  const afterPatch1 = (await patch1.json()) as DecisionView;
  const patch2 = await request.patch(`${API}/decisions/${decision.id}`, {
    headers: owner,
    data: { choice: "No", expectedVersion: afterPatch1.version },
  });
  expect(patch2.status(), "patch 2").toBe(200);

  // Timeline lists the decision with recorded versions.
  const timeline = (await (
    await request.get(`${API}/projects/${projectId}/time-travel`, { headers: owner })
  ).json()) as Array<{ decisionId: string; versions: number[] }>;
  const entry = timeline.find((t) => t.decisionId === decision.id);
  expect(entry, "timeline contains decision").toBeTruthy();
  expect(entry!.versions.length).toBeGreaterThanOrEqual(3);

  // Exact reconstruction of v1 reproduces the original title.
  const v1 = (await (
    await request.get(`${API}/decisions/${decision.id}/time-travel?version=1`, {
      headers: owner,
    })
  ).json()) as Reconstruction;
  expect(v1.exact).toBe(true);
  expect(v1.resolvedVersion).toBe(1);
  expect(v1.snapshot.title).toBe("Original title");

  // Beyond-latest request resolves to latest with explicit gaps.
  const beyond = (await (
    await request.get(`${API}/decisions/${decision.id}/time-travel?version=99`, {
      headers: owner,
    })
  ).json()) as Reconstruction;
  expect(beyond.exact).toBe(false);
  expect(beyond.gaps.length).toBeGreaterThan(0);
  expect(beyond.resolvedVersion).toBeLessThan(99);

  // Diff v1..latest is material with a title field change.
  const diff = (await (
    await request.get(`${API}/decisions/${decision.id}/time-travel/diff?from=1`, {
      headers: owner,
    })
  ).json()) as DiffView;
  expect(["MATERIAL", "CRITICAL", "MINOR"]).toContain(diff.materiality);
  expect(diff.fieldChanges.some((f) => f.field === "title")).toBe(true);

  // Restore drafts a change request; canonical decision untouched.
  const restoreRes = await request.post(`${API}/projects/${projectId}/time-travel/restore`, {
    headers: owner,
    data: { decisionId: decision.id, version: 1 },
  });
  expect(restoreRes.status(), "restore").toBe(201);
  const cr = (await restoreRes.json()) as CrView;
  expect(cr.status).toBe("DRAFT");

  const decisionAfter = (await (
    await request.get(`${API}/decisions/${decision.id}`, { headers: owner })
  ).json()) as DecisionView;
  expect(decisionAfter.title).toBe("Revised title");

  // Viewer cannot restore; outsider gets 404 everywhere.
  expect(
    (
      await request.post(`${API}/projects/${projectId}/time-travel/restore`, {
        headers: viewer,
        data: { decisionId: decision.id, version: 1 },
      })
    ).status(),
    "viewer restore forbidden",
  ).toBe(403);
  expect(
    (
      await request.get(`${API}/decisions/${decision.id}/time-travel`, { headers: outsider })
    ).status(),
    "outsider reconstruction 404",
  ).toBe(404);
  expect(
    (await request.get(`${API}/projects/${projectId}/time-travel`, { headers: outsider })).status(),
    "outsider timeline 404",
  ).toBe(404);

  // UI: panel reconstructs and shows gaps/exact state.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.getByLabel("Decision time travel");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await panel.getByLabel("Time-travel decision").selectOption(decision.id);
  await fillSettled(panel.getByLabel("Requested version"), "99");
  await panel.getByRole("button", { name: "Reconstruct", exact: true }).click({ timeout: 20_000 });
  await expect(panel.getByText(/beyond the latest/)).toBeVisible({ timeout: 20_000 });
});

import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave B (3.8.4–3.8.8) — capture/import, AI generation, hierarchy,
 * structured editor, acceptance criteria (fake provider).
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

test("requirements capture: extract, generate, editor, criteria, hierarchy, split", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `req-b-${stamp}@example.com`;
  const wsName = `ReqB WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Req B User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Capture Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Capture Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Requirements", exact: true })
    .click({ timeout: 20_000 });
  const workspace = page.getByLabel(/requirements workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/requirements navigator/i);
  const workbench = workspace.getByLabel(/requirements workbench/i);
  const list = navigator.getByLabel(/requirement list/i);
  const detail = workbench.getByLabel(/requirement detail/i);
  const capture = workbench.getByLabel(/capture and generate requirements/i);

  // ---- Pre-create the would-be duplicate (REQ-001) ----
  await fillSettled(
    navigator.getByLabel(/requirement title/i),
    "Patients can book appointments (fake AI)",
  );
  await fillSettled(
    navigator.getByLabel(/requirement description/i),
    "Patients book slots online.",
  );
  await navigator.getByRole("button", { name: /create requirement/i }).click({ timeout: 20_000 });
  await expect(list).toContainText("REQ-001", { timeout: 15_000 });

  // ---- Extract from notes: duplicate flagged, new candidate created ----
  await fillSettled(
    capture.getByLabel(/notes text/i),
    "Clinic notes: patients book appointments online and pick an available slot. The system shows a confirmation after booking.",
  );
  await capture.getByRole("button", { name: /extract candidates/i }).click({ timeout: 20_000 });
  const extractPreview = capture.getByLabel(/extraction preview/i);
  await expect(extractPreview).toBeVisible({ timeout: 60_000 });
  await expect(extractPreview).toContainText("Patients can book appointments (fake AI)");
  await expect(extractPreview).toContainText(/Duplicate of REQ-001/);
  await expect(extractPreview).toContainText("Booking confirmations are sent (fake AI)");
  await capture
    .getByRole("button", { name: /create selected extracted requirements/i })
    .click({ timeout: 20_000 });
  await expect(list).toContainText("Booking confirmations are sent (fake AI)", { timeout: 15_000 });
  await expect(capture).toContainText(/Created 1 requirement/);

  // ---- Generate from feature text ----
  await fillSettled(capture.getByLabel(/generation focus/i), "MVP appointment booking for clinics");
  await capture.getByRole("button", { name: /generate requirements/i }).click({ timeout: 20_000 });
  const genPreview = capture.getByLabel(/generation preview/i);
  await expect(genPreview).toBeVisible({ timeout: 60_000 });
  await expect(genPreview).toContainText("Users can book appointments (fake AI)");
  await capture
    .getByRole("button", { name: /create selected generated requirements/i })
    .click({ timeout: 20_000 });
  await expect(list).toContainText("Users can book appointments (fake AI)", { timeout: 15_000 });

  // ---- Editor: rationale/target user + manual criterion on REQ-002 ----
  await list
    .getByRole("button", { name: /Booking confirmations are sent/i })
    .click({ timeout: 20_000 });
  await expect(detail).toContainText("REQ-002", { timeout: 15_000 });
  await fillSettled(detail.getByLabel(/rationale/i), "Clinics asked for pickup confirmation.");
  await fillSettled(detail.getByLabel(/target user/i), "Receptionists");
  await detail.getByRole("button", { name: /save requirement/i }).click({ timeout: 20_000 });
  await expect(detail.getByLabel(/rationale/i)).toHaveValue(/pickup confirmation/, {
    timeout: 15_000,
  });

  const criteriaRegion = detail.getByLabel("Acceptance criteria", { exact: true });
  await fillSettled(
    criteriaRegion.getByLabel(/criterion text/i),
    "Confirmation shows the booked slot.",
  );
  await criteriaRegion.getByLabel(/criterion format/i).selectOption("CHECKLIST");
  await criteriaRegion.getByRole("button", { name: /add criterion/i }).click({ timeout: 20_000 });
  await expect(criteriaRegion).toContainText("Confirmation shows the booked slot.", {
    timeout: 15_000,
  });

  // ---- AI: generate criteria (append) ----
  await detail.getByRole("button", { name: /generate criteria/i }).click({ timeout: 20_000 });
  const revisePreview = detail.getByLabel(/ai revision preview/i);
  await expect(revisePreview).toBeVisible({ timeout: 60_000 });
  await expect(revisePreview).toContainText(/slot becomes available again/);
  await revisePreview.getByRole("button", { name: /append criteria/i }).click({ timeout: 20_000 });
  await expect(criteriaRegion).toContainText(/slot becomes available again/, { timeout: 15_000 });

  // ---- AI: clarify (apply revised description) ----
  await detail.getByRole("button", { name: /clarify with ai/i }).click({ timeout: 20_000 });
  await expect(revisePreview).toBeVisible({ timeout: 60_000 });
  await expect(revisePreview).toContainText(/Fake provider revised description/);
  await revisePreview
    .getByRole("button", { name: /apply revised text/i })
    .click({ timeout: 20_000 });
  await expect(detail.getByLabel(/^description$/i)).toHaveValue(
    /Fake provider revised description/,
    {
      timeout: 15_000,
    },
  );

  // ---- AI: split (creates child requirements) ----
  await detail.getByRole("button", { name: /split requirement/i }).click({ timeout: 20_000 });
  await expect(revisePreview).toBeVisible({ timeout: 60_000 });
  await revisePreview
    .getByRole("button", { name: /create split requirements/i })
    .click({ timeout: 20_000 });
  await expect(list).toContainText("Split part A (fake AI)", { timeout: 15_000 });

  // ---- Hierarchy: parent the generated requirement under REQ-002 ----
  await list
    .getByRole("button", { name: /Users can book appointments \(fake AI\)/i })
    .click({ timeout: 20_000 });
  await expect(detail).toContainText(/REQ-003/, { timeout: 15_000 });
  await detail.getByLabel(/parent requirement/i).selectOption({
    label: "REQ-002 Booking confirmations are sent (fake AI)",
  });
  await detail.getByRole("button", { name: /save requirement/i }).click({ timeout: 20_000 });

  const hierarchyPanel = workbench.getByLabel(/requirements hierarchy/i);
  await expect(hierarchyPanel).toContainText("REQ-002", { timeout: 15_000 });
  await expect(hierarchyPanel).toContainText("REQ-003");

  // ---- API spot-checks ----
  const listRes = await request.get(`${API}/projects/${projectId}/requirements`, { headers });
  const rows = (await listRes.json()) as Array<{
    id: string;
    key: string;
    title: string;
    rationale: string | null;
    targetUser: string | null;
    origin: string;
    parentId: string | null;
    description: string;
    version: number;
    acceptanceCriteria: Array<{ text: string }>;
  }>;
  const req2 = rows.find((r) => r.key === "REQ-002");
  expect(req2?.rationale).toContain("pickup confirmation");
  expect(req2?.targetUser).toBe("Receptionists");
  expect(req2?.origin).toBe("INFERRED");
  expect(req2?.description).toContain("Fake provider revised description");
  expect(req2?.acceptanceCriteria.length).toBeGreaterThanOrEqual(3);

  const req3 = rows.find((r) => r.key === "REQ-003");
  expect(req3?.parentId).toBe(req2?.id);
  expect(req3?.acceptanceCriteria.length).toBe(2);

  const hierRes = await request.get(`${API}/projects/${projectId}/requirements/hierarchy`, {
    headers,
  });
  expect(hierRes.status()).toBe(200);
  interface HierNode {
    requirement: { key: string };
    children: HierNode[];
  }
  const roots = (await hierRes.json()) as HierNode[];
  const findNode = (nodes: HierNode[], key: string): HierNode | null => {
    for (const n of nodes) {
      if (n.requirement.key === key) return n;
      const hit = findNode(n.children, key);
      if (hit) return hit;
    }
    return null;
  };
  const req2Node = findNode(roots, "REQ-002");
  expect(req2Node?.children.some((c) => c.requirement.key === "REQ-003")).toBe(true);

  // Cycle guard: parenting REQ-002 under REQ-003 must be rejected (400).
  const cycle = await request.patch(`${API}/requirements/${req2!.id}`, {
    headers,
    data: { parentId: req3!.id, expectedVersion: req2!.version ?? 1 },
  });
  // version may have moved; fetch fresh version first if needed
  if (cycle.status() === 409) {
    const freshRes = await request.get(`${API}/requirements/${req2!.id}`, { headers });
    const fresh = (await freshRes.json()) as { version: number };
    const retry = await request.patch(`${API}/requirements/${req2!.id}`, {
      headers,
      data: { parentId: req3!.id, expectedVersion: fresh.version },
    });
    expect(retry.status()).toBe(400);
  } else {
    expect(cycle.status()).toBe(400);
  }
});

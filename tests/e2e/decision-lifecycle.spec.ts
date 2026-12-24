import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.11 (Wave K) — lifecycle & governance: guarded
 * transitions, reviewer assignment + decide loop, separation of
 * duties (requester ≠ approver), APPROVED material immutability,
 * stale-version 409, authz classes, workbench lifecycle UI.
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
  status: string;
  version: number;
  approvedBy: string | null;
  reviewerId: string | null;
}
interface Review {
  id: string;
  status: string;
  reviewerId: string;
}

test("lifecycle & governance: transitions, SoD, reviews, immutability, UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-k-${stamp}@example.com`;
  const wsName = `DecK WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision K User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Governance Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Governance Project").first()).toBeVisible({ timeout: 15_000 });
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

  const reviewer = await signupViaApi("Decision K Reviewer", `dec-k-reviewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-k-reviewer-${stamp}@example.com`, role: "member" },
      })
    ).status(),
  ).toBe(201);
  const reviewerId = (
    (await (await request.get(`${API}/auth/get-session`, { headers: reviewer })).json()) as {
      user: { id: string };
    }
  ).user.id;
  const viewer = await signupViaApi("Decision K Viewer", `dec-k-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-k-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Decision K Outsider", `dec-k-out-${stamp}@example.com`);

  const createDecision = async (title: string): Promise<Decision> => {
    const res = await request.post(`${API}/projects/${projectId}/decisions`, {
      headers: owner,
      data: { title, question: "Q?", choice: "Original choice" },
    });
    expect(res.status(), title).toBe(201);
    return (await res.json()) as Decision;
  };
  const transition = (id: string, action: string, version: number, headers: Hdrs = owner) =>
    request.post(`${API}/decisions/${id}/lifecycle`, {
      headers,
      data: { action, expectedVersion: version },
    });
  const getDecision = async (id: string) =>
    (await (await request.get(`${API}/decisions/${id}`, { headers: owner })).json()) as Decision;

  // Main flow: DRAFT → PROPOSED → IN_REVIEW → (review) APPROVED.
  const d1 = await createDecision("Governed choice");
  expect(d1.status).toBe("DRAFT");
  // Invalid jump DRAFT → APPROVED rejected.
  expect((await transition(d1.id, "APPROVED", 1)).status()).toBe(400);
  const p1 = (await (await transition(d1.id, "PROPOSED", 1)).json()) as Decision;
  expect(p1.status).toBe("PROPOSED");
  expect(p1.version).toBe(2);
  // Stale version conflicts.
  expect((await transition(d1.id, "IN_REVIEW", 1)).status()).toBe(409);
  const p2 = (await (await transition(d1.id, "IN_REVIEW", 2)).json()) as Decision;
  expect(p2.status).toBe("IN_REVIEW");

  // Assign reviewer; only the reviewer may decide.
  const revRes = await request.post(`${API}/decisions/${d1.id}/reviews`, {
    headers: owner,
    data: { reviewerId },
  });
  expect(revRes.status()).toBe(201);
  const review = (await revRes.json()) as Review;
  expect(review.status).toBe("PENDING");
  const afterAssign = await getDecision(d1.id);
  expect(afterAssign.reviewerId).toBe(reviewerId);

  const decide = (status: string, headers: Hdrs) =>
    request.post(`${API}/decisions/${d1.id}/reviews/${review.id}/decide`, {
      headers,
      data: { status },
    });
  expect((await decide("APPROVED", owner)).status()).toBe(403);
  expect((await decide("APPROVED", viewer)).status()).toBe(403);
  const decided = (await (await decide("APPROVED", reviewer)).json()) as Review;
  expect(decided.status).toBe("APPROVED");
  const approved = await getDecision(d1.id);
  expect(approved.status).toBe("APPROVED");
  expect(approved.approvedBy).toBe(reviewerId);

  // APPROVED immutability: material change 409, rationale edit allowed.
  const material = await request.patch(`${API}/decisions/${d1.id}`, {
    headers: owner,
    data: { choice: "Silently rewritten choice", expectedVersion: approved.version },
  });
  expect(material.status()).toBe(409);
  const benign = await request.patch(`${API}/decisions/${d1.id}`, {
    headers: owner,
    data: { rationale: "Post-approval clarification note.", expectedVersion: approved.version },
  });
  expect(benign.status()).toBe(200);

  // Separation of duties without an assigned reviewer.
  const d2 = await createDecision("Self approval attempt");
  await transition(d2.id, "PROPOSED", 1);
  await transition(d2.id, "IN_REVIEW", 2);
  expect((await transition(d2.id, "APPROVED", 3)).status()).toBe(400);

  // Request-changes loop returns the decision to PROPOSED.
  const d3 = await createDecision("Needs changes");
  await transition(d3.id, "PROPOSED", 1);
  await transition(d3.id, "IN_REVIEW", 2);
  const rev3 = (await (
    await request.post(`${API}/decisions/${d3.id}/reviews`, {
      headers: owner,
      data: { reviewerId },
    })
  ).json()) as Review;
  const dec3 = await request.post(`${API}/decisions/${d3.id}/reviews/${rev3.id}/decide`, {
    headers: reviewer,
    data: { status: "CHANGES_REQUESTED", note: "Add evidence first." },
  });
  expect(dec3.status()).toBe(201);
  expect((await getDecision(d3.id)).status).toBe("PROPOSED");

  // Authz: viewer transition 403, outsider 404.
  const d4 = await createDecision("UI governed");
  expect((await transition(d4.id, "PROPOSED", 1, viewer)).status()).toBe(403);
  expect((await transition(d4.id, "PROPOSED", 1, outsider)).status()).toBe(404);

  // UI: submit the fresh draft from the workbench.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Decision explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 20_000 });
  await explorer.getByRole("button", { name: /UI governed/ }).click({ timeout: 20_000 });
  const workbench = page.getByLabel("Decision workbench", { exact: true });
  await workbench
    .getByRole("button", { name: "Submit for review", exact: true })
    .click({ timeout: 20_000 });
  await expect(workbench.getByText(/PROPOSED · v2/)).toBeVisible({ timeout: 20_000 });
});

import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.21 (Wave I1) — decision comments, @mentions, and
 * notification wiring: review assignment, mention, status-change,
 * and comment notifications land in the 3.10 inbox with preference
 * suppression honored; comment CRUD is author-scoped.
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

interface Comment {
  id: string;
  body: string;
  mentions: string[];
}
interface NotifList {
  items: Array<{ kind: string }>;
  unreadCount: number;
}

test("collab: comments, mentions, notification hooks + prefs, UI", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-collab-${stamp}@example.com`;
  const wsName = `DecCollab WS ${stamp}`;
  const reviewerEmail = `dec-collab-rev-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Collab User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Collab Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Collab Project").first()).toBeVisible({ timeout: 15_000 });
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

  const reviewer = await signupViaApi("Collab Reviewer", reviewerEmail);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: reviewerEmail, role: "member" },
      })
    ).status(),
  ).toBe(201);
  const reviewerId = (
    (await (await request.get(`${API}/auth/get-session`, { headers: reviewer })).json()) as {
      user: { id: string };
    }
  ).user.id;
  const viewer = await signupViaApi("Collab Viewer", `dec-collab-view-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-collab-view-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Collab Outsider", `dec-collab-out-${stamp}@example.com`);

  const notifications = async (headers: Hdrs): Promise<NotifList> =>
    (await (
      await request.get(`${API}/projects/${projectId}/tasks/notifications?limit=100`, { headers })
    ).json()) as NotifList;
  const countKind = (list: NotifList, kind: string) =>
    list.items.filter((i) => i.kind === kind).length;

  const created = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: { title: "Ship WhatsApp MVP", question: "Ship WhatsApp?", choice: "Yes" },
  });
  expect(created.status(), "create decision").toBe(201);
  const decision = (await created.json()) as { id: string; version: number };

  // Review assignment notifies the reviewer.
  const reviewRes = await request.post(`${API}/decisions/${decision.id}/reviews`, {
    headers: owner,
    data: { reviewerId },
  });
  expect(reviewRes.status(), "create review").toBe(201);
  expect(
    countKind(await notifications(reviewer), "decision.review_requested"),
  ).toBeGreaterThanOrEqual(1);

  // Mention comment resolves the reviewer and notifies them.
  const c1 = await request.post(`${API}/decisions/${decision.id}/comments`, {
    headers: owner,
    data: { body: `@${reviewerEmail} please take a look` },
  });
  expect(c1.status(), "comment with mention").toBe(201);
  const comment1 = (await c1.json()) as Comment;
  expect(comment1.mentions).toContain(reviewerId);
  expect(countKind(await notifications(reviewer), "decision.mentioned")).toBeGreaterThanOrEqual(1);

  // Lifecycle transition notifies the assigned reviewer.
  const decisionView = (await (
    await request.get(`${API}/decisions/${decision.id}`, { headers: owner })
  ).json()) as { version: number };
  const trans = await request.post(`${API}/decisions/${decision.id}/lifecycle`, {
    headers: owner,
    data: { action: "PROPOSED", expectedVersion: decisionView.version },
  });
  expect(trans.status(), "transition PROPOSED").toBe(201);
  expect(
    countKind(await notifications(reviewer), "decision.status_changed"),
  ).toBeGreaterThanOrEqual(1);

  // Preference suppression: reviewer mutes mentions, gets no new one.
  const prefRes = await request.put(`${API}/projects/${projectId}/tasks/notification-preferences`, {
    headers: reviewer,
    data: { prefs: { "decision.mentioned": false } },
  });
  expect(prefRes.status(), "set prefs").toBe(200);
  const beforeMute = countKind(await notifications(reviewer), "decision.mentioned");
  const c2 = await request.post(`${API}/decisions/${decision.id}/comments`, {
    headers: owner,
    data: { body: `@${reviewerEmail} muted mention` },
  });
  expect(c2.status()).toBe(201);
  expect(countKind(await notifications(reviewer), "decision.mentioned")).toBe(beforeMute);

  // Reviewer comment notifies the owner (commented).
  const c3 = await request.post(`${API}/decisions/${decision.id}/comments`, {
    headers: reviewer,
    data: { body: "Reviewer acknowledgement" },
  });
  expect(c3.status(), "reviewer comment").toBe(201);
  expect(countKind(await notifications(owner), "decision.commented")).toBeGreaterThanOrEqual(1);

  // Authz: viewer cannot comment; outsider 404; non-author cannot edit.
  expect(
    (
      await request.post(`${API}/decisions/${decision.id}/comments`, {
        headers: viewer,
        data: { body: "viewer says hi" },
      })
    ).status(),
    "viewer comment forbidden",
  ).toBe(403);
  expect(
    (await request.get(`${API}/decisions/${decision.id}/comments`, { headers: outsider })).status(),
    "outsider comments 404",
  ).toBe(404);
  expect(
    (
      await request.patch(`${API}/decisions/${decision.id}/comments/${comment1.id}`, {
        headers: reviewer,
        data: { body: "hijack" },
      })
    ).status(),
    "non-author patch forbidden",
  ).toBe(403);

  // Author edits and deletes own comment.
  const patched = await request.patch(`${API}/decisions/${decision.id}/comments/${comment1.id}`, {
    headers: owner,
    data: { body: "edited body" },
  });
  expect(patched.status(), "author patch").toBe(200);
  expect(((await patched.json()) as Comment).body).toBe("edited body");
  const deleted = await request.delete(`${API}/decisions/${decision.id}/comments/${comment1.id}`, {
    headers: owner,
  });
  expect(deleted.status()).toBe(200);

  // UI: comments panel posts and lists.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const row = page.getByRole("button", { name: /· Ship WhatsApp MVP ·/ }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  const panel = page.getByLabel("Decision comments");
  for (let attempt = 0; attempt < 4; attempt++) {
    await row.click({ timeout: 20_000 });
    try {
      await expect(panel).toBeVisible({ timeout: 5_000 });
      break;
    } catch {
      // Detail fetch may need another selection pass.
    }
  }
  await fillSettled(panel.getByLabel("Comment body"), "UI comment hello");
  await panel.getByRole("button", { name: "Comment", exact: true }).click({ timeout: 20_000 });
  await expect(panel.getByText("UI comment hello")).toBeVisible({ timeout: 20_000 });
});

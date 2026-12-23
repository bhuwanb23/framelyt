import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.9.20 (Wave N) — collaboration & UX: threaded comments with
 * stored-only mentions (explicit ∪ @tokens), one-level replies
 * (reply-to-reply 400), idempotent resolve, bulk updates with
 * per-item updated/skipped outcomes, named branch with lineage
 * (independent copy), unified activity timeline, viewer-write 403 /
 * outsider 404 / anon 401, collaboration panel UI, Gantt
 * drag-reschedule persisting shifted dates, presentation mode and
 * the "/" search shortcut.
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
  parentId: string | null;
  body: string;
  mentions: string[];
  resolvedAt: string | null;
  replies: Comment[];
}

test("roadmap collaboration: comments/mentions/resolve, bulk, branch, activity, gantt drag, presentation", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-n-${stamp}@example.com`;
  const wsName = `RmN WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap N User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  const signupBtn = page.getByRole("button", { name: "Create account", exact: true });
  await signupBtn.click({ timeout: 20_000 });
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
  const owner = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const wsList = await request.get(`${API}/workspaces`, { headers: owner });
  expect(wsList.status()).toBe(200);
  const workspaces = (await wsList.json()) as Array<{ id: string; name: string }>;
  const workspaceId = workspaces.find((w) => w.name === wsName)!.id;

  const viewerEmail = `rm-n-viewer-${stamp}@example.com`;
  const viewer = await signupViaApi("Roadmap N Viewer", viewerEmail);
  const addRes = await request.post(`${API}/workspaces/${workspaceId}/members`, {
    headers: owner,
    data: { email: viewerEmail, role: "viewer" },
  });
  expect(addRes.status(), "add viewer member").toBe(201);
  const outsider = await signupViaApi("Roadmap N Outsider", `rm-n-out-${stamp}@example.com`);

  // Seed roadmap + dated Alpha/Beta items.
  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers: owner,
    data: { title: "Collab Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  const mkItem = async (title: string, startDate: string, endDate: string) => {
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers: owner,
      data: { roadmapId, title, itemType: "FEATURE", startDate, endDate },
    });
    expect(res.status(), `create ${title}`).toBe(201);
    return (await res.json()) as { id: string; version: number; startDate: string | null };
  };
  const alpha = await mkItem("Alpha", "2026-01-05T00:00:00.000Z", "2026-01-09T00:00:00.000Z");
  const beta = await mkItem("Beta", "2026-01-12T00:00:00.000Z", "2026-01-16T00:00:00.000Z");

  // --- Comments: mentions merge explicit ids ∪ @tokens in body. ---
  const commentRes = await request.post(`${API}/roadmaps/${roadmapId}/comments`, {
    headers: owner,
    data: {
      body: "Please review this @user-99 and @team-lead",
      itemId: alpha.id,
      mentionUserIds: ["explicit-1"],
    },
  });
  expect(commentRes.status()).toBe(201);
  const root = (await commentRes.json()) as Comment;
  expect(root.mentions).toContain("user-99");
  expect(root.mentions).toContain("team-lead");
  expect(root.mentions).toContain("explicit-1");
  expect(root.parentId).toBeNull();
  expect(root.resolvedAt).toBeNull();

  // One-level reply.
  const replyRes = await request.post(`${API}/roadmaps/${roadmapId}/comments`, {
    headers: owner,
    data: { body: "Looking now", parentId: root.id },
  });
  expect(replyRes.status()).toBe(201);
  const reply = (await replyRes.json()) as Comment;
  expect(reply.parentId).toBe(root.id);

  // Reply-to-reply rejected.
  const nestedRes = await request.post(`${API}/roadmaps/${roadmapId}/comments`, {
    headers: owner,
    data: { body: "Too deep", parentId: reply.id },
  });
  expect(nestedRes.status()).toBe(400);

  // Resolve via the reply resolves the thread root; resolving again is idempotent.
  const resolveRes = await request.post(
    `${API}/roadmaps/${roadmapId}/comments/${reply.id}/resolve`,
    { headers: owner, data: {} },
  );
  expect(resolveRes.status()).toBe(201);
  const resolved = (await resolveRes.json()) as Comment;
  expect(resolved.id).toBe(root.id);
  expect(resolved.resolvedAt).toBeTruthy();
  const resolveAgain = await request.post(
    `${API}/roadmaps/${roadmapId}/comments/${root.id}/resolve`,
    { headers: owner, data: {} },
  );
  expect(resolveAgain.status()).toBe(201);
  expect(((await resolveAgain.json()) as Comment).resolvedAt).toBe(resolved.resolvedAt);

  // Thread list shape.
  const listRes = await request.get(`${API}/roadmaps/${roadmapId}/comments`, { headers: owner });
  expect(listRes.status()).toBe(200);
  const threads = (await listRes.json()) as Comment[];
  const thread = threads.find((c) => c.id === root.id)!;
  expect(thread).toBeTruthy();
  expect(thread.replies.map((r) => r.id)).toContain(reply.id);
  expect(thread.resolvedAt).toBeTruthy();

  // Authorization: viewer cannot comment, outsider gets 404, anon 401.
  const viewerComment = await request.post(`${API}/roadmaps/${roadmapId}/comments`, {
    headers: viewer,
    data: { body: "viewer says hi" },
  });
  expect(viewerComment.status()).toBe(403);
  const outsiderList = await request.get(`${API}/roadmaps/${roadmapId}/comments`, {
    headers: outsider,
  });
  expect(outsiderList.status()).toBe(404);
  const anonList = await request.get(`${API}/roadmaps/${roadmapId}/comments`);
  expect(anonList.status()).toBe(401);

  // --- Bulk update: one applied, version-conflict skipped, missing skipped. ---
  const bulkRes = await request.post(`${API}/roadmaps/${roadmapId}/items/bulk-update`, {
    headers: owner,
    data: {
      updates: [
        { itemId: alpha.id, expectedVersion: alpha.version, fields: { planningStatus: "PLANNED" } },
        { itemId: beta.id, expectedVersion: 99, fields: { planningStatus: "PLANNED" } },
        { itemId: "missing-item-id-1", expectedVersion: 1, fields: { planningStatus: "PLANNED" } },
      ],
    },
  });
  expect(bulkRes.status()).toBe(201);
  const bulk = (await bulkRes.json()) as {
    updated: Array<{ itemId: string; version: number }>;
    skipped: Array<{ itemId: string; reason: string }>;
  };
  expect(bulk.updated).toHaveLength(1);
  expect(bulk.updated[0]!.itemId).toBe(alpha.id);
  expect(bulk.updated[0]!.version).toBeGreaterThan(alpha.version);
  expect(bulk.skipped).toHaveLength(2);
  expect(bulk.skipped.map((s) => s.itemId).sort()).toEqual([beta.id, "missing-item-id-1"].sort());
  expect(bulk.skipped.find((s) => s.itemId === beta.id)?.reason).toMatch(/version/i);

  const alphaNowRes = await request.get(`${API}/roadmap-items/${alpha.id}`, { headers: owner });
  expect(alphaNowRes.status()).toBe(200);
  const alphaNow = (await alphaNowRes.json()) as { version: number; planningStatus: string };
  expect(alphaNow.planningStatus).toBe("PLANNED");
  expect(alphaNow.version).toBe(bulk.updated[0]!.version);

  // Viewer bulk update forbidden.
  const viewerBulk = await request.post(`${API}/roadmaps/${roadmapId}/items/bulk-update`, {
    headers: viewer,
    data: {
      updates: [
        { itemId: beta.id, expectedVersion: beta.version, fields: { planningStatus: "PLANNED" } },
      ],
    },
  });
  expect(viewerBulk.status()).toBe(403);

  // --- Branch: independent copy with lineage, source untouched. ---
  const branchRes = await request.post(`${API}/roadmaps/${roadmapId}/branches`, {
    headers: owner,
    data: { name: "mvp-fast-launch" },
  });
  expect(branchRes.status()).toBe(201);
  const branch = (await branchRes.json()) as {
    id: string;
    title: string;
    lineage: { sourceRoadmapId: string; branchName: string } | null;
  };
  expect(branch.lineage?.sourceRoadmapId).toBe(roadmapId);
  expect(branch.lineage?.branchName).toBe("mvp-fast-launch");
  expect(branch.id).not.toBe(roadmapId);

  const branchItemsRes = await request.get(`${API}/roadmaps/${branch.id}/items`, {
    headers: owner,
  });
  expect(branchItemsRes.status()).toBe(200);
  const branchItems = (await branchItemsRes.json()) as Array<{ title: string }>;
  expect(branchItems.map((i) => i.title).sort()).toEqual(["Alpha", "Beta"]);

  const sourceItemsRes = await request.get(`${API}/roadmaps/${roadmapId}/items`, {
    headers: owner,
  });
  expect(((await sourceItemsRes.json()) as unknown[]).length).toBe(2);

  // --- Activity: comments + audits present. ---
  const activityRes = await request.get(`${API}/roadmaps/${roadmapId}/activity`, {
    headers: owner,
  });
  expect(activityRes.status()).toBe(200);
  const activity = (await activityRes.json()) as Array<{ kind: string; summary: string }>;
  expect(activity.some((a) => a.kind === "comment")).toBe(true);
  expect(activity.some((a) => a.kind === "audit")).toBe(true);

  // --- UI: collaboration panel posting, Gantt drag, presentation, shortcut. ---
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 15_000 });
  await explorer.getByRole("button", { name: "Collab Roadmap", exact: true }).click({
    timeout: 20_000,
  });

  const panel = page.getByLabel("Roadmap collaboration", { exact: true });
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await fillSettled(panel.getByLabel("Comment body", { exact: true }), "UI comment from spec");
  await panel.getByRole("button", { name: "Post comment", exact: true }).click({ timeout: 20_000 });
  await expect(panel.getByText("UI comment from spec")).toBeVisible({ timeout: 20_000 });

  // Bulk via UI: select Alpha, apply PLANNED, result line appears.
  const alphaBox = panel.getByLabel("Bulk select Alpha", { exact: true });
  await alphaBox.check({ timeout: 20_000 });
  await panel.getByRole("button", { name: "Apply bulk update", exact: true }).click({
    timeout: 20_000,
  });
  await expect(panel.getByText(/Updated \d+ item\(s\)/)).toBeVisible({ timeout: 20_000 });

  // Branch via UI.
  await fillSettled(panel.getByLabel("Branch name", { exact: true }), "ui-branch");
  await panel.getByRole("button", { name: "Create branch", exact: true }).click({
    timeout: 20_000,
  });
  await expect(panel.getByText(/Branch "ui-branch" created/)).toBeVisible({ timeout: 30_000 });

  // Gantt drag-reschedule persists shifted dates.
  const views = page.getByLabel("Roadmap views", { exact: true });
  await views.getByLabel("Roadmap view type", { exact: true }).selectOption("GANTT", {
    timeout: 20_000,
  });
  const alphaBeforeRes = await request.get(`${API}/roadmap-items/${alpha.id}`, { headers: owner });
  const alphaBefore = (await alphaBeforeRes.json()) as { startDate: string | null };
  const bar = page.locator(`[data-gantt-bar="${alpha.id}"]`);
  await expect(bar).toBeVisible({ timeout: 20_000 });
  await bar.scrollIntoViewIfNeeded();
  const box = await bar.boundingBox();
  expect(box).toBeTruthy();
  const cx = box!.x + box!.width / 2;
  const cy = box!.y + box!.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy, { steps: 6 });
  await page.mouse.move(cx + 140, cy, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(
      async () => {
        const res = await request.get(`${API}/roadmap-items/${alpha.id}`, { headers: owner });
        const item = (await res.json()) as { startDate: string | null };
        return item.startDate;
      },
      { timeout: 20_000 },
    )
    .not.toBe(alphaBefore.startDate);

  // Presentation mode hides the explorer; Escape restores it.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Presentation", exact: true }).click({ timeout: 20_000 });
  await expect(explorer).toBeHidden({ timeout: 10_000 });
  await page.keyboard.press("Escape");
  await expect(explorer).toBeVisible({ timeout: 10_000 });

  // "/" focuses roadmap search when not typing in a field.
  await page.getByRole("heading", { name: "Roadmap Studio" }).click({ timeout: 10_000 });
  await page.keyboard.press("/");
  await expect(page.getByLabel("Search roadmaps", { exact: true })).toBeFocused({
    timeout: 10_000,
  });
});

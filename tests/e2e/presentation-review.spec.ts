import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.19: review comments — slide/element anchored
 * threads, @mention resolution against workspace membership,
 * author-scoped edits, resolve/reopen, activity trail, outsider
 * denial, request-review via lifecycle submit, and the studio
 * review panel (post/reply flow). Review-workflow scope only.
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

type Json = Record<string, unknown>;

async function readJson(res: {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
}): Promise<Json> {
  const body = (await res.json()) as Json;
  expect(res.ok(), JSON.stringify(body)).toBeTruthy();
  return body;
}

interface Comment {
  id: string;
  body: string;
  slideId: string | null;
  elementId: string | null;
  mentions: string[];
  parentId: string | null;
  resolvedAt: string | null;
}

test("review: anchored comments, mentions, threads, resolve, activity, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-review-${stamp}@example.com`;
  const reviewerEmail = `pres-review-rev-${stamp}@example.com`;
  const reviewerLocal = reviewerEmail.split("@")[0] ?? "";
  const wsName = `PresReview WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Review Owner");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Review Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Review Project").first()).toBeVisible({ timeout: 15_000 });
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

  const reviewer = await signupViaApi("Review Teammate", reviewerEmail);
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
  const outsider = await signupViaApi("Outsider", `pres-review-out-${stamp}@example.com`);

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers: owner,
      data: { title: "Review deck" },
    }),
  );
  const deckId = deck.id as string;
  const slide = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers: owner,
      data: {
        expectedVersion: deck.version,
        elements: [
          {
            id: "t-1",
            kind: "TEXT",
            text: "Claim to review",
            x: 40,
            y: 40,
            width: 600,
            height: 80,
          },
        ],
      },
    }),
  );
  const slideId = slide.id as string;
  const commentsUrl = `${API}/presentations/${deckId}/comments`;

  // Anchored comment with a resolved member mention.
  const root = (await readJson(
    await request.post(commentsUrl, {
      headers: owner,
      data: {
        body: `Please tighten this claim @${reviewerLocal}`,
        slideId,
        elementId: "t-1",
      },
    }),
  )) as unknown as Comment;
  expect(root.slideId).toBe(slideId);
  expect(root.elementId).toBe("t-1");
  expect(root.mentions).toEqual([reviewerId]);

  // Anchor validation.
  const badSlide = await request.post(commentsUrl, {
    headers: owner,
    data: { body: "x", slideId: "no-such-slide" },
  });
  expect(badSlide.status()).toBe(400);
  const badElement = await request.post(commentsUrl, {
    headers: owner,
    data: { body: "x", slideId, elementId: "no-such-element" },
  });
  expect(badElement.status()).toBe(400);
  const elementOnly = await request.post(commentsUrl, {
    headers: owner,
    data: { body: "x", elementId: "t-1" },
  });
  expect(elementOnly.status()).toBe(400);

  // One-level threading.
  const reply = (await readJson(
    await request.post(commentsUrl, {
      headers: reviewer,
      data: { body: "On it — tightening now.", parentId: root.id },
    }),
  )) as unknown as Comment;
  expect(reply.parentId).toBe(root.id);
  expect(reply.slideId).toBe(slideId);
  const nested = await request.post(commentsUrl, {
    headers: owner,
    data: { body: "too deep", parentId: reply.id },
  });
  expect(nested.status()).toBe(400);

  // Author-scoped edits; mentions re-resolve.
  const foreignEdit = await request.patch(`${commentsUrl}/${root.id}`, {
    headers: reviewer,
    data: { body: "not mine" },
  });
  expect(foreignEdit.status()).toBe(403);
  const edited = (await readJson(
    await request.patch(`${commentsUrl}/${root.id}`, {
      headers: owner,
      data: { body: "Reworded claim, no mention now." },
    }),
  )) as unknown as Comment;
  expect(edited.mentions).toEqual([]);

  // Resolve / reopen by any member.
  const resolved = (await readJson(
    await request.post(`${commentsUrl}/${root.id}/resolve`, {
      headers: reviewer,
      data: { resolved: true },
    }),
  )) as unknown as Comment;
  expect(resolved.resolvedAt).toBeTruthy();
  const reopened = (await readJson(
    await request.post(`${commentsUrl}/${root.id}/resolve`, {
      headers: owner,
      data: { resolved: false },
    }),
  )) as unknown as Comment;
  expect(reopened.resolvedAt).toBeNull();

  // Outsider cannot read the thread.
  const outsiderRead = await request.get(commentsUrl, { headers: outsider });
  expect([403, 404]).toContain(outsiderRead.status());

  // Activity trail carries the comment events.
  const activity = (await readJson(
    await request.get(`${API}/presentations/${deckId}/activity`, { headers: owner }),
  )) as unknown as Array<{ action: string }>;
  expect(activity.some((a) => a.action === "presentation.commented")).toBe(true);
  expect(activity.some((a) => a.action === "presentation.comment.resolved")).toBe(true);

  // Request review rides the lifecycle (submit -> IN_REVIEW).
  const freshDeck = await readJson(
    await request.get(`${API}/presentations/${deckId}`, { headers: owner }),
  );
  const submitted = await readJson(
    await request.post(`${API}/presentations/${deckId}/transition`, {
      headers: owner,
      data: { action: "submit", expectedVersion: freshDeck.version },
    }),
  );
  expect(submitted.status).toBe("IN_REVIEW");

  // UI: panel posts + replies; request-review button is disabled in review.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const panel = page.getByLabel("Review comments");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByRole("button", { name: "Request review" })).toBeDisabled({
    timeout: 20_000,
  });

  await panel.getByLabel("Comment body").fill("UI thread note");
  await panel.getByRole("button", { name: "Post comment" }).click();
  await expect(panel).toContainText("UI thread note", { timeout: 20_000 });

  await panel.getByRole("button", { name: new RegExp(`Reply to comment ${root.id}`) }).click();
  await panel.getByLabel("Comment body").fill("UI reply text");
  await panel.getByRole("button", { name: "Post comment" }).click();
  await expect(panel).toContainText("UI reply text", { timeout: 20_000 });
  await expect(panel).toContainText("presentation.commented", { timeout: 20_000 });
});

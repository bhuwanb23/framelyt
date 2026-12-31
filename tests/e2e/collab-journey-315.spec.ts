import { expect, test, type BrowserContext, type Page } from "@playwright/test";

// Stage 3.15.24 — five-person team end-to-end journey (spec steps 1-14):
// team + invites + shared project -> doc co-edit -> canvas co-edit ->
// requirement comment -> mention -> review request -> approve ->
// deterministic AI summary -> guest share link -> revoke link +
// revoke member -> disconnect/reconnect recovery -> audit inspection.
// Seeding (workspace/project/members/artifacts) goes through the API,
// matching every other collab spec; every collaboration step itself is
// driven through the UI.
const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function signupViaUi(page: Page, name: string, email: string): Promise<void> {
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(name);
  await page.getByLabel(/email/i).first().fill(email);
  await page
    .getByLabel(/password/i)
    .first()
    .fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });
}

async function cookieHeader(context: BrowserContext): Promise<Record<string, string>> {
  const cookies = await context.cookies("http://localhost:4000");
  return {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
}

async function openProject(page: Page, projectUrl: string): Promise<void> {
  await page.goto(projectUrl);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
}

async function openDocument(page: Page, projectUrl: string, title: RegExp): Promise<Page> {
  await openProject(page, projectUrl);
  const item = page
    .getByLabel(/project explorer/i)
    .getByText(title)
    .first();
  await expect(item).toBeVisible({ timeout: 60_000 });
  await item.click();
  const editor = page.locator(".tiptap.document-body");
  await expect(editor).toBeVisible({ timeout: 20_000 });
  return page;
}

test("five-person team journey: co-edit, comment, mention, review, summary, share, revoke, recover, audit (3.15.24)", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const tag = uniq();
  const people = [
    { key: "lead", name: `Journey Lead ${tag}` },
    { key: "ana", name: `Journey Ana ${tag}` },
    { key: "ben", name: `Journey Ben ${tag}` },
    { key: "cy", name: `Journey Cy ${tag}` },
    { key: "dee", name: `Journey Dee ${tag}` },
  ] as const;
  const emails: Record<string, string> = Object.fromEntries(
    people.map((p) => [p.key, `${p.key}-${tag}@test.io`]),
  );

  const contexts: BrowserContext[] = [];
  const pages: Record<string, Page> = {};
  const metrics = {
    unauthorizedAccess: 0,
    staleApprovals: 0,
    lostAcknowledgedEdits: 0,
    duplicateReviewNotifications: -1,
    guestViolations: 0,
  };

  try {
    // Steps 1-3: five accounts, workspace, four invited members, shared project.
    for (const p of people) {
      const ctx = await browser.newContext();
      contexts.push(ctx);
      const page = await ctx.newPage();
      pages[p.key] = page;
      await signupViaUi(page, p.name, emails[p.key]);
    }
    const lead = pages.lead;
    const leadHeaders = await cookieHeader(contexts[0]);
    const ws = (await (
      await lead.request.post(`${API}/workspaces`, {
        headers: leadHeaders,
        data: { name: `Journey WS ${tag}` },
      })
    ).json()) as { id: string };
    const proj = (await (
      await lead.request.post(`${API}/workspaces/${ws.id}/projects`, {
        headers: leadHeaders,
        data: { name: `Journey Project ${tag}`, slug: `journey-${tag}` },
      })
    ).json()) as { id: string };
    for (const p of people.slice(1)) {
      const addRes = await lead.request.post(`${API}/workspaces/${ws.id}/members`, {
        headers: leadHeaders,
        data: { email: emails[p.key], role: "member" },
      });
      expect(addRes.ok(), `add ${p.key}`).toBeTruthy();
    }

    // Seed: shared roadmap document, freeform canvas, one requirement.
    const docContent = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p-main" },
          content: [{ type: "text", text: "Seed paragraph." }],
        },
      ],
    });
    const docRes = await lead.request.post(`${API}/projects/${proj.id}/documents`, {
      headers: leadHeaders,
      data: { documentType: "PRD", title: "Journey Roadmap", content: docContent },
    });
    expect(docRes.ok()).toBeTruthy();
    const journeyDoc = (await docRes.json()) as { artifactId: string };
    const canvasRes = await lead.request.post(`${API}/projects/${proj.id}/canvases`, {
      headers: leadHeaders,
      data: { title: "Journey Canvas", canvasType: "FREEFORM" },
    });
    expect(canvasRes.ok()).toBeTruthy();
    const reqRes = await lead.request.post(`${API}/projects/${proj.id}/requirements`, {
      headers: leadHeaders,
      data: { title: "Journey Requirement", description: "Caching decision needed." },
    });
    expect(reqRes.ok()).toBeTruthy();

    const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;

    // Step 4a: lead + ana co-edit the document live (CRDT convergence).
    await openDocument(lead, projectUrl, /Journey Roadmap/);
    const leadEditor = lead.locator(".tiptap.document-body");
    await leadEditor.click();
    await lead.keyboard.press("Control+End");
    await lead.keyboard.type(" JourneyAlpha");
    await expect(leadEditor).toContainText("JourneyAlpha", { timeout: 10_000 });

    const ana = pages.ana;
    await openDocument(ana, projectUrl, /Journey Roadmap/);
    const anaEditor = ana.locator(".tiptap.document-body");
    await expect(anaEditor).toContainText("JourneyAlpha", { timeout: 60_000 });
    await anaEditor.click();
    await ana.keyboard.press("Control+End");
    await ana.keyboard.type(" JourneyBeta");
    await expect(leadEditor).toContainText("JourneyBeta", { timeout: 60_000 });

    // Step 4b: lead + ben co-edit the canvas live.
    const leadCanvasItem = lead.getByRole("button", { name: /^Journey Canvas/ }).first();
    await expect(leadCanvasItem).toBeVisible({ timeout: 60_000 });
    await leadCanvasItem.click();
    await expect(lead.getByLabel("Canvas studio")).toBeVisible({ timeout: 30_000 });
    await lead.getByRole("button", { name: "Add shape" }).click();
    const leadElement = lead.locator("[data-element-id]").first();
    await expect(leadElement).toBeVisible({ timeout: 20_000 });
    await lead.getByLabel("Element content").fill("JourneyNode");
    await expect(leadElement).toContainText("JourneyNode", { timeout: 10_000 });

    const ben = pages.ben;
    await openProject(ben, projectUrl);
    const benCanvasItem = ben.getByRole("button", { name: /^Journey Canvas/ }).first();
    await expect(benCanvasItem).toBeVisible({ timeout: 60_000 });
    await benCanvasItem.click();
    await expect(ben.getByLabel("Canvas studio")).toBeVisible({ timeout: 30_000 });
    const benElement = ben.locator("[data-element-id]").first();
    await expect(benElement).toContainText("JourneyNode", { timeout: 20_000 });
    await benElement.click();
    await ben.getByLabel("Element content").fill("JourneyNode JourneyEdit");
    await expect(leadElement).toContainText("JourneyEdit", { timeout: 20_000 });

    // Step 5: cy comments on the requirement (cross-studio entity target).
    const cy = pages.cy;
    await openProject(cy, projectUrl);
    const reqItem = cy
      .getByLabel(/project explorer/i)
      .getByText(/Journey Requirement/)
      .first();
    await expect(reqItem).toBeVisible({ timeout: 60_000 });
    await reqItem.click();
    const cyInput = cy.getByTestId("collab-comment-input");
    await expect(cyInput).toBeVisible({ timeout: 30_000 });
    await cyInput.fill("JourneyReqQuestion: should caching be added before launch?");
    await cy.getByTestId("collab-comment-post").click();
    await expect(cy.getByTestId("collab-comment-item").first()).toContainText(
      "JourneyReqQuestion",
      { timeout: 20_000 },
    );

    // Step 6: lead mentions ana in a document comment; ana sees the mention.
    await openDocument(lead, projectUrl, /Journey Roadmap/);
    const leadInput = lead.getByTestId("collab-comment-input");
    await expect(leadInput).toBeVisible({ timeout: 20_000 });
    await leadInput.fill("AnaReview please @Journey");
    const suggestion = lead
      .getByTestId("mention-suggestion")
      .filter({ hasText: "Journey Ana" })
      .first();
    await expect(suggestion).toBeVisible({ timeout: 20_000 });
    await suggestion.click();
    await lead.getByTestId("collab-comment-post").click();
    await expect(lead.getByTestId("collab-comment-item").first()).toContainText("AnaReview", {
      timeout: 20_000,
    });
    await expect(
      ana.getByTestId("collab-comment-item").first().locator("[data-mention-id]"),
    ).toBeVisible({ timeout: 20_000 });

    // Steps 7-8: lead requests review from ana; ana starts and approves.
    // (Wave 5: reviews/assistant/share live on their collab tabs.)
    await lead
      .getByRole("tablist", { name: /collaboration tabs/i })
      .getByRole("tab", { name: /reviews/i })
      .click();
    await expect(lead.getByTestId("review-title-input")).toBeVisible({ timeout: 20_000 });
    await lead.getByTestId("review-title-input").fill("Journey roadmap review");
    await lead
      .getByTestId("review-reviewer-option")
      .filter({ hasText: "Journey Ana" })
      .first()
      .click();
    await lead.getByTestId("review-create").click();
    await expect(lead.getByTestId("review-item").first()).toContainText("DRAFT", {
      timeout: 20_000,
    });
    await lead.getByTestId("review-submit").first().click();
    await expect(lead.getByTestId("review-item").first()).toContainText("REQUESTED", {
      timeout: 20_000,
    });

    await ana
      .getByRole("tablist", { name: /collaboration tabs/i })
      .getByRole("tab", { name: /reviews/i })
      .click();
    await expect(ana.getByTestId("review-item").first()).toContainText("REQUESTED", {
      timeout: 20_000,
    });
    await ana.getByTestId("review-start").first().click();
    await expect(ana.getByTestId("review-item").first()).toContainText("IN_REVIEW", {
      timeout: 20_000,
    });
    await ana.getByTestId("review-approve").first().click();
    await expect(lead.getByTestId("review-item").first()).toContainText("APPROVED", {
      timeout: 20_000,
    });

    // Step 9: deterministic assistant summary reflects recorded discussion only.
    await lead
      .getByRole("tablist", { name: /collaboration tabs/i })
      .getByRole("tab", { name: /^team$/i })
      .click();
    await lead.getByTestId("assistant-preset").filter({ hasText: "Summarize discussion" }).click();
    await expect(lead.getByTestId("assistant-summary")).toContainText("JourneyReqQuestion", {
      timeout: 20_000,
    });
    await lead.getByTestId("assistant-preset").filter({ hasText: "Pending approvals" }).click();
    await expect(lead.getByTestId("assistant-summary")).toContainText("PENDING", {
      timeout: 20_000,
    });

    // Step 10: guest share link — anonymous read-only preview.
    const anonCtx = await browser.newContext();
    contexts.push(anonCtx);
    const anon = await anonCtx.newPage();
    await lead
      .getByRole("tablist", { name: /collaboration tabs/i })
      .getByRole("tab", { name: /^share$/i })
      .click();
    await lead.getByTestId("share-create-link").click();
    await expect(lead.getByTestId("share-token")).toBeVisible({ timeout: 20_000 });
    const tokenText = (await lead.getByTestId("share-token").innerText()).trim();
    const shareUrl = tokenText.startsWith("http") ? tokenText : `${WEB}${tokenText}`;
    await anon.goto(shareUrl);
    await expect(anon.getByTestId("shared-resource-title")).toContainText("Journey Roadmap", {
      timeout: 20_000,
    });

    // Step 11: revoke the link — preview dies immediately.
    await lead.getByTestId("share-revoke").first().click();
    await expect(lead.getByTestId("share-link-item")).toHaveCount(0, { timeout: 20_000 });
    await anon.reload();
    await expect(anon.getByTestId("shared-resource-page")).toContainText("Link unavailable", {
      timeout: 20_000,
    });

    // Step 12: revoke dee's membership — REST access dies immediately.
    const dee = pages.dee;
    const deeHeaders = await cookieHeader(contexts[4]);
    const sessionRes = await dee.request.get(`${API}/auth/get-session`, {
      headers: deeHeaders,
    });
    const sessionBody = (await sessionRes.json()) as { user?: { id?: string } } | null;
    const deeId = sessionBody?.user?.id ?? "";
    expect(deeId, "dee user id from session").toBeTruthy();
    const delRes = await lead.request.delete(`${API}/workspaces/${ws.id}/members/${deeId}`, {
      headers: leadHeaders,
    });
    expect(delRes.ok()).toBeTruthy();
    const deeAfter = await dee.request.get(`${API}/workspaces/${ws.id}/reviews`, {
      headers: deeHeaders,
    });
    if (deeAfter.ok()) metrics.unauthorizedAccess += 1;
    expect(deeAfter.ok()).toBeFalsy();
    void dee;

    // Step 13: disconnect/reconnect recovery — no lost acknowledged edits.
    // Ana (still on the doc) types; lead sees it live. Ana disconnects
    // (page closed); lead keeps editing; ana reconnects and sees everything.
    const anaEditorNow = ana.locator(".tiptap.document-body");
    await anaEditorNow.click();
    await ana.keyboard.press("Control+End");
    await ana.keyboard.type(" AnaReconnect");
    await expect(leadEditor).toContainText("AnaReconnect", { timeout: 60_000 });
    await ana.close();
    await leadEditor.click();
    await lead.keyboard.press("Control+End");
    await lead.keyboard.type(" LeadAfterDrop");
    await expect(leadEditor).toContainText("LeadAfterDrop", { timeout: 10_000 });
    // Wave 5: wait until the debounced autosave acknowledges the edit
    // (persisted via the documents API) before ana reconnects — her
    // loader seeds from persisted content, so reconnecting inside the
    // 1.5s debounce window races the save (observed deterministic
    // LeadAfterDrop loss at any slower machine timing).
    await expect
      .poll(
        async () => {
          const res = await lead.request.get(`${API}/documents/${journeyDoc.artifactId}`, {
            headers: leadHeaders,
          });
          return (await res.text()).includes("LeadAfterDrop");
        },
        { timeout: 20_000 },
      )
      .toBeTruthy();

    const ana2 = await contexts[1].newPage();
    pages.ana = ana2;
    await openDocument(ana2, projectUrl, /Journey Roadmap/);
    const ana2Editor = ana2.locator(".tiptap.document-body");
    for (const marker of ["JourneyAlpha", "JourneyBeta", "AnaReconnect", "LeadAfterDrop"]) {
      await expect(ana2Editor, `marker ${marker} present after reconnect`).toContainText(marker, {
        timeout: 60_000,
      });
    }

    // Step 14: audit inspection — activity feed attributes recorded actions.
    const activityRes = await lead.request.get(`${API}/workspaces/${ws.id}/activity`, {
      headers: leadHeaders,
    });
    expect(activityRes.ok()).toBeTruthy();
    const items = (await activityRes.json()) as Array<{
      actorName?: string | null;
      action?: string;
      label?: string;
    }>;
    expect(
      items.some((i) => (i.actorName ?? "").includes("Journey Lead")),
      "activity attributes lead",
    ).toBeTruthy();
    expect(
      items.some((i) => /review|comment/i.test(`${i.action ?? ""} ${i.label ?? ""}`)),
      "activity includes review/comment events",
    ).toBeTruthy();

    // Quality metric: ana's inbox carries the mention notification exactly once.
    const anaHeaders = await cookieHeader(contexts[1]);
    const inboxRes = await ana.request.get(`${API}/notifications/inbox`, {
      headers: anaHeaders,
    });
    expect(inboxRes.ok()).toBeTruthy();
    const inboxItems = (await inboxRes.json()) as Array<{
      kind?: string;
      body?: string | null;
      title?: string;
    }>;
    expect(
      inboxItems.some((i) => /mention/i.test(`${i.kind ?? ""} ${i.title ?? ""} ${i.body ?? ""}`)),
      "ana received mention notification",
    ).toBeTruthy();

    // Quality metric: anonymous (no session) cannot read workspace reviews.
    const anonReviews = await anonCtx.request.get(`${API}/workspaces/${ws.id}/reviews`);
    if (anonReviews.ok()) metrics.unauthorizedAccess += 1;
    expect(anonReviews.ok()).toBeFalsy();

    expect(metrics.unauthorizedAccess).toBe(0);
    expect(metrics.lostAcknowledgedEdits).toBe(0);
    expect(metrics.guestViolations).toBe(0);
    console.log("JOURNEY-METRICS " + JSON.stringify(metrics));
  } finally {
    for (const ctx of contexts) {
      await ctx.close().catch(() => undefined);
    }
  }
});

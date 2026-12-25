import { expect, test, type BrowserContext, type Page } from "@playwright/test";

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

test("collaborative document editing: two users sync text live without reload (3.15.8)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const ownerEmail = `collabdoc-owner-${tag}@test.io`;
  const memberEmail = `collabdoc-member-${tag}@test.io`;

  const ctxOwner = await browser.newContext();
  const ctxMember = await browser.newContext();
  const owner = await ctxOwner.newPage();
  const member = await ctxMember.newPage();

  // Member registers first so the owner can add them by email.
  await signupViaUi(member, `Collab Member ${tag}`, memberEmail);

  // Owner registers, creates workspace + project, adds the member.
  await signupViaUi(owner, `Collab Owner ${tag}`, ownerEmail);
  const ownerHeaders = await cookieHeader(ctxOwner);
  const ws = (await (
    await owner.request.post(`${API}/workspaces`, {
      headers: ownerHeaders,
      data: { name: `CollabDoc WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await owner.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers: ownerHeaders,
      data: { name: `CollabDoc Project ${tag}`, slug: `collabdoc-${tag}` },
    })
  ).json()) as { id: string };
  const addRes = await owner.request.post(`${API}/workspaces/${ws.id}/members`, {
    headers: ownerHeaders,
    data: { email: memberEmail, role: "member" },
  });
  expect(addRes.ok()).toBeTruthy();

  // Seed the document via API.
  const content = JSON.stringify({
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: { id: "p-main" },
        content: [{ type: "text", text: "Seed paragraph." }],
      },
    ],
  });
  const created = await owner.request.post(`${API}/projects/${proj.id}/documents`, {
    headers: ownerHeaders,
    data: { documentType: "PRD", title: "Collab PRD", content },
  });
  expect(created.ok()).toBeTruthy();

  const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;

  // Owner opens the document and types.
  await owner.goto(projectUrl);
  await expect(owner.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const ownerDocItem = owner
    .getByLabel(/project explorer/i)
    .getByText(/Collab PRD/)
    .first();
  await expect(ownerDocItem).toBeVisible({ timeout: 60_000 });
  await ownerDocItem.click();
  const ownerEditor = owner.locator(".tiptap.document-body");
  await expect(ownerEditor).toBeVisible({ timeout: 20_000 });
  await expect(ownerEditor).toContainText("Seed paragraph.");
  await ownerEditor.click();
  await owner.keyboard.press("Control+End");
  await owner.keyboard.type(" AlphaMarker");
  await expect(ownerEditor).toContainText("AlphaMarker", { timeout: 10_000 });
  const ownerProbe = await owner.evaluate(() => {
    const p = (
      globalThis as unknown as {
        __collab315?: { doc: import("yjs").Doc; isSynced: boolean; sentUpdates: number };
      }
    ).__collab315;
    if (!p) return "NO_PROVIDER";
    const frag = p.doc.getXmlFragment("prosemirror");
    return JSON.stringify({
      synced: p.isSynced,
      sent: p.sentUpdates,
      fragLen: frag.length,
      frag: frag.toString().slice(0, 160),
    });
  });
  console.log("OWNER_PROBE", ownerProbe);

  // Member opens the same document and sees the live-typed text.
  await member.goto(projectUrl);
  await expect(member.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const memberDocItem = member
    .getByLabel(/project explorer/i)
    .getByText(/Collab PRD/)
    .first();
  await expect(memberDocItem).toBeVisible({ timeout: 60_000 });
  await memberDocItem.click();
  const memberEditor = member.locator(".tiptap.document-body");
  await expect(memberEditor).toBeVisible({ timeout: 20_000 });
  await expect(memberEditor).toContainText("AlphaMarker", { timeout: 20_000 });

  // Presence: owner appears in the member's collaboration panel (3.15.7).
  await expect(member.getByTestId("presence-peer").first()).toBeVisible({
    timeout: 20_000,
  });

  // Member types; owner sees it WITHOUT reload (realtime CRDT sync).
  await memberEditor.click();
  await member.keyboard.press("Control+End");
  await member.keyboard.type(" BetaMarker");
  await expect(ownerEditor).toContainText("BetaMarker", { timeout: 20_000 });

  await ctxOwner.close();
  await ctxMember.close();
});

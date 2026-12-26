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

async function openDocument(page: Page, projectUrl: string, title: RegExp): Promise<void> {
  await page.goto(projectUrl);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const item = page
    .getByLabel(/project explorer/i)
    .getByText(title)
    .first();
  await expect(item).toBeVisible({ timeout: 60_000 });
  await item.click();
  await expect(page.locator(".tiptap.document-body")).toBeVisible({ timeout: 20_000 });
}

test("mentions: @-suggestions insert member token; mentioned member sees rendered mention (3.15.12)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const ownerEmail = `collabmen-owner-${tag}@test.io`;
  const memberEmail = `collabmen-member-${tag}@test.io`;
  const memberName = `MentionTarget ${tag}`;

  const ctxOwner = await browser.newContext();
  const ctxMember = await browser.newContext();
  const owner = await ctxOwner.newPage();
  const member = await ctxMember.newPage();

  await signupViaUi(member, memberName, memberEmail);
  await signupViaUi(owner, `Mention Owner ${tag}`, ownerEmail);
  const ownerHeaders = await cookieHeader(ctxOwner);
  const ws = (await (
    await owner.request.post(`${API}/workspaces`, {
      headers: ownerHeaders,
      data: { name: `CollabMentions WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await owner.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers: ownerHeaders,
      data: { name: `CollabMentions Project ${tag}`, slug: `collabmen-${tag}` },
    })
  ).json()) as { id: string };
  const addRes = await owner.request.post(`${API}/workspaces/${ws.id}/members`, {
    headers: ownerHeaders,
    data: { email: memberEmail, role: "member" },
  });
  expect(addRes.ok()).toBeTruthy();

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
    data: { documentType: "PRD", title: "Mention PRD", content },
  });
  expect(created.ok()).toBeTruthy();

  const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;

  // Owner types @query in the composer; the permission-aware
  // suggestion dropdown offers the workspace member.
  await openDocument(owner, projectUrl, /Mention PRD/);
  const input = owner.getByTestId("collab-comment-input");
  await expect(input).toBeVisible({ timeout: 20_000 });
  await input.fill("Hello @Mention");
  const suggestion = owner
    .getByTestId("mention-suggestion")
    .filter({ hasText: "MentionTarget" })
    .first();
  await expect(suggestion).toBeVisible({ timeout: 20_000 });
  await suggestion.click();
  // Token inserted as @userId (raw id, rendered as name when posted).
  await expect(input).not.toContainText("MentionTarget");
  await owner.getByTestId("collab-comment-post").click();
  await expect(owner.getByTestId("collab-comment-item").first()).toContainText("MentionTarget", {
    timeout: 20_000,
  });

  // Member opens the document and sees their rendered mention.
  await openDocument(member, projectUrl, /Mention PRD/);
  const item = member.getByTestId("collab-comment-item").first();
  await expect(item).toContainText("MentionTarget", { timeout: 20_000 });
  await expect(item.locator("[data-mention-id]")).toBeVisible({ timeout: 20_000 });

  await ctxOwner.close();
  await ctxMember.close();
});

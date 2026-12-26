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

test("unified comments: post, reply and resolve sync between two users without reload (3.15.11)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const ownerEmail = `collabcmt-owner-${tag}@test.io`;
  const memberEmail = `collabcmt-member-${tag}@test.io`;

  const ctxOwner = await browser.newContext();
  const ctxMember = await browser.newContext();
  const owner = await ctxOwner.newPage();
  const member = await ctxMember.newPage();

  await signupViaUi(member, `Comment Member ${tag}`, memberEmail);
  await signupViaUi(owner, `Comment Owner ${tag}`, ownerEmail);
  const ownerHeaders = await cookieHeader(ctxOwner);
  const ws = (await (
    await owner.request.post(`${API}/workspaces`, {
      headers: ownerHeaders,
      data: { name: `CollabComments WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await owner.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers: ownerHeaders,
      data: { name: `CollabComments Project ${tag}`, slug: `collabcmt-${tag}` },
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
    data: { documentType: "PRD", title: "Comment PRD", content },
  });
  expect(created.ok()).toBeTruthy();

  const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;

  // Owner opens the document and posts a root comment from the panel.
  await openDocument(owner, projectUrl, /Comment PRD/);
  const ownerInput = owner.getByTestId("collab-comment-input");
  await expect(ownerInput).toBeVisible({ timeout: 20_000 });
  await ownerInput.fill("Kickoff comment XYZ");
  await owner.getByTestId("collab-comment-post").click();
  await expect(owner.getByTestId("collab-comment-item").first()).toContainText(
    "Kickoff comment XYZ",
    { timeout: 20_000 },
  );

  // Member opens the same document and sees the comment.
  await openDocument(member, projectUrl, /Comment PRD/);
  await expect(member.getByTestId("collab-comment-item").first()).toContainText(
    "Kickoff comment XYZ",
    { timeout: 20_000 },
  );

  // Member replies; owner sees it WITHOUT reload (realtime event).
  await member.getByTestId("collab-comment-reply").first().click();
  await member.getByTestId("collab-comment-reply-input").fill("Reply from member ABC");
  await member.getByTestId("collab-comment-reply-post").click();
  await expect(owner.getByTestId("collab-comments")).toContainText("Reply from member ABC", {
    timeout: 20_000,
  });

  // Owner resolves the root; member sees the Resolved badge live.
  await owner.getByTestId("collab-comment-resolve").first().click();
  await expect(member.getByTestId("collab-comment-item").first()).toContainText("Resolved", {
    timeout: 20_000,
  });

  await ctxOwner.close();
  await ctxMember.close();
});

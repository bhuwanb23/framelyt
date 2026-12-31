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

test("review requests: draft → submit → approve syncs between two users (3.15.13-14)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const ownerEmail = `collabrev-owner-${tag}@test.io`;
  const memberEmail = `collabrev-member-${tag}@test.io`;
  const memberName = `Review Member ${tag}`;

  const ctxOwner = await browser.newContext();
  const ctxMember = await browser.newContext();
  const owner = await ctxOwner.newPage();
  const member = await ctxMember.newPage();

  await signupViaUi(member, memberName, memberEmail);
  await signupViaUi(owner, `Review Owner ${tag}`, ownerEmail);
  const ownerHeaders = await cookieHeader(ctxOwner);
  const ws = (await (
    await owner.request.post(`${API}/workspaces`, {
      headers: ownerHeaders,
      data: { name: `CollabReviews WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await owner.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers: ownerHeaders,
      data: { name: `CollabReviews Project ${tag}`, slug: `collabrev-${tag}` },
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
    data: { documentType: "PRD", title: "Review PRD", content },
  });
  expect(created.ok()).toBeTruthy();

  const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;

  // Owner opens the document, creates a review draft naming the member,
  // and submits it. (Wave 5: reviews live on the Reviews collab tab.)
  await openDocument(owner, projectUrl, /Review PRD/);
  await owner
    .getByRole("tablist", { name: /collaboration tabs/i })
    .getByRole("tab", { name: /reviews/i })
    .click();
  await expect(owner.getByTestId("review-title-input")).toBeVisible({ timeout: 20_000 });
  await owner.getByTestId("review-title-input").fill("Approve the PRD draft");
  await owner
    .getByTestId("review-reviewer-option")
    .filter({ hasText: "Review Member" })
    .first()
    .click();
  await owner.getByTestId("review-create").click();
  await expect(owner.getByTestId("review-item").first()).toContainText("DRAFT", {
    timeout: 20_000,
  });
  await owner.getByTestId("review-submit").first().click();
  await expect(owner.getByTestId("review-item").first()).toContainText("REQUESTED", {
    timeout: 20_000,
  });

  // Member opens the same document, starts the review and approves.
  await openDocument(member, projectUrl, /Review PRD/);
  await member
    .getByRole("tablist", { name: /collaboration tabs/i })
    .getByRole("tab", { name: /reviews/i })
    .click();
  await expect(member.getByTestId("review-item").first()).toContainText("REQUESTED", {
    timeout: 20_000,
  });
  await member.getByTestId("review-start").first().click();
  await expect(member.getByTestId("review-item").first()).toContainText("IN_REVIEW", {
    timeout: 20_000,
  });
  await member.getByTestId("review-approve").first().click();

  // Owner sees APPROVED without reload (realtime review.decided event).
  await expect(owner.getByTestId("review-item").first()).toContainText("APPROVED", {
    timeout: 20_000,
  });

  await ctxOwner.close();
  await ctxMember.close();
});

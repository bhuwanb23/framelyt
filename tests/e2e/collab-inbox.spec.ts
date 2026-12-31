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

test("notification inbox + activity: mention notification read, activity entries attributed (3.15.15-16)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const ownerEmail = `collabinbox-owner-${tag}@test.io`;
  const memberEmail = `collabinbox-member-${tag}@test.io`;

  const ctxOwner = await browser.newContext();
  const ctxMember = await browser.newContext();
  const owner = await ctxOwner.newPage();
  const member = await ctxMember.newPage();

  await signupViaUi(member, `Inbox Member ${tag}`, memberEmail);
  await signupViaUi(owner, `Inbox Owner ${tag}`, ownerEmail);
  const ownerHeaders = await cookieHeader(ctxOwner);
  const memberHeaders = await cookieHeader(ctxMember);
  const ws = (await (
    await owner.request.post(`${API}/workspaces`, {
      headers: ownerHeaders,
      data: { name: `CollabInbox WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await owner.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers: ownerHeaders,
      data: { name: `CollabInbox Project ${tag}`, slug: `collabinbox-${tag}` },
    })
  ).json()) as { id: string };
  const addRes = await owner.request.post(`${API}/workspaces/${ws.id}/members`, {
    headers: ownerHeaders,
    data: { email: memberEmail, role: "member" },
  });
  expect(addRes.ok()).toBeTruthy();

  // Discover the member's user id via mention suggestions.
  const sugg = await (
    await owner.request.get(`${API}/workspaces/${ws.id}/mentions/suggestions?q=Inbox`, {
      headers: ownerHeaders,
    })
  ).json();
  const memberId = (sugg as { userId: string; name: string }[]).find((s) =>
    s.name.includes("Member"),
  )?.userId;
  expect(memberId).toBeTruthy();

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
    data: { documentType: "PRD", title: "Inbox PRD", content },
  });
  expect(created.ok()).toBeTruthy();
  const artifactId = (await created.json()).artifactId as string;

  // Owner posts a comment mentioning the member (API-driven, stable).
  const commentRes = await owner.request.post(`${API}/workspaces/${ws.id}/comments`, {
    headers: ownerHeaders,
    data: {
      targetType: "ARTIFACT",
      targetId: artifactId,
      body: `Please look @${memberId}`,
    },
  });
  expect(commentRes.ok()).toBeTruthy();

  const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;
  await openDocument(member, projectUrl, /Inbox PRD/);

  // The inbox slot surfaces the mention notification, unread = 1.
  // (Wave 5: notifications live on the Team collab tab; activity on Activity.)
  const collabTab = (name: RegExp) =>
    member.getByRole("tablist", { name: /collaboration tabs/i }).getByRole("tab", { name });
  await collabTab(/^team$/i).click();
  await expect(member.getByTestId("notification-item").first()).toBeVisible({ timeout: 20_000 });
  await expect(member.getByTestId("notification-item").first()).toContainText("mentioned", {
    timeout: 20_000,
  });
  await expect(member.getByTestId("notification-unread-count")).toHaveText("1", {
    timeout: 20_000,
  });

  // Activity feed attributes the comment to the owner.
  await collabTab(/^activity$/i).click();
  await expect(member.getByTestId("activity-list")).toContainText("commented", { timeout: 20_000 });
  await expect(member.getByTestId("activity-list")).toContainText(`Inbox Owner ${tag}`, {
    timeout: 20_000,
  });

  // Clicking the notification (no deep link set → stays) marks it read.
  await collabTab(/^team$/i).click();
  await member.getByTestId("notification-item").first().click();
  await expect(member.getByTestId("notification-unread-count")).toHaveText("0", {
    timeout: 20_000,
  });

  void memberHeaders;
  await ctxOwner.close();
  await ctxMember.close();
});

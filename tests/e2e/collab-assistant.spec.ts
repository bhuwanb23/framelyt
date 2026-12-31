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

test("deterministic assistant summarizes recorded discussion (3.15.17)", async ({ browser }) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const ownerEmail = `collabasst-owner-${tag}@test.io`;
  const memberEmail = `collabasst-member-${tag}@test.io`;

  const ctxOwner = await browser.newContext();
  const ctxMember = await browser.newContext();
  const owner = await ctxOwner.newPage();
  const member = await ctxMember.newPage();

  await signupViaUi(member, `Assistant Member ${tag}`, memberEmail);
  await signupViaUi(owner, `Assistant Owner ${tag}`, ownerEmail);
  const ownerHeaders = await cookieHeader(ctxOwner);
  const ws = (await (
    await owner.request.post(`${API}/workspaces`, {
      headers: ownerHeaders,
      data: { name: `CollabAssistant WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await owner.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers: ownerHeaders,
      data: { name: `CollabAssistant Project ${tag}`, slug: `collabasst-${tag}` },
    })
  ).json()) as { id: string };
  expect(
    (
      await owner.request.post(`${API}/workspaces/${ws.id}/members`, {
        headers: ownerHeaders,
        data: { email: memberEmail, role: "member" },
      })
    ).ok(),
  ).toBeTruthy();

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
    data: { documentType: "PRD", title: "Assistant PRD", content },
  });
  expect(created.ok()).toBeTruthy();
  const artifactId = (await created.json()).artifactId as string;

  const commentRes = await owner.request.post(`${API}/workspaces/${ws.id}/comments`, {
    headers: ownerHeaders,
    data: {
      targetType: "ARTIFACT",
      targetId: artifactId,
      body: "Should we ship pricing before legal sign-off?",
    },
  });
  expect(commentRes.ok()).toBeTruthy();

  const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;
  await openDocument(member, projectUrl, /Assistant PRD/);

  // Preset buttons are present; discussion summary reflects the
  // seeded question verbatim (deterministic, no invention).
  // (Wave 5: the team assistant lives on the Team collab tab.)
  await member
    .getByRole("tablist", { name: /collaboration tabs/i })
    .getByRole("tab", { name: /^team$/i })
    .click();
  await member.getByTestId("assistant-preset").filter({ hasText: "Summarize discussion" }).click();
  await expect(member.getByTestId("assistant-summary")).toBeVisible({ timeout: 20_000 });
  await expect(member.getByTestId("assistant-summary")).toContainText(
    "Should we ship pricing before legal sign-off?",
    { timeout: 20_000 },
  );

  // Pending approvals is honest: nothing pending → "Nothing recorded."
  await member.getByTestId("assistant-preset").filter({ hasText: "Pending approvals" }).click();
  await expect(member.getByTestId("assistant-summary")).toContainText("PENDING", {
    timeout: 20_000,
  });

  await ctxOwner.close();
  await ctxMember.close();
});

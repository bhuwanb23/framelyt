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

test("share link: public read-only preview works, revocation kills it (3.15.19)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const ownerEmail = `collabshare-owner-${tag}@test.io`;

  const ctxOwner = await browser.newContext();
  const ctxPublic = await browser.newContext();
  const owner = await ctxOwner.newPage();
  const pub = await ctxPublic.newPage();

  await signupViaUi(owner, `Share Owner ${tag}`, ownerEmail);
  const ownerHeaders = await cookieHeader(ctxOwner);
  const ws = (await (
    await owner.request.post(`${API}/workspaces`, {
      headers: ownerHeaders,
      data: { name: `CollabShare WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await owner.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers: ownerHeaders,
      data: { name: `CollabShare Project ${tag}`, slug: `collabshare-${tag}` },
    })
  ).json()) as { id: string };

  const content = JSON.stringify({
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: { id: "p-main" },
        content: [{ type: "text", text: "Shared roadmap body text." }],
      },
    ],
  });
  const created = await owner.request.post(`${API}/projects/${proj.id}/documents`, {
    headers: ownerHeaders,
    data: { documentType: "PRD", title: "Roadmap 2027", content },
  });
  expect(created.ok()).toBeTruthy();

  const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;
  await openDocument(owner, projectUrl, /Roadmap 2027/);

  // Create a share link from the panel; the token URL appears once.
  // (Wave 5: the share panel lives on the Share collab tab.)
  await owner
    .getByRole("tablist", { name: /collaboration tabs/i })
    .getByRole("tab", { name: /^share$/i })
    .click();
  await owner.getByTestId("share-create-link").click();
  await expect(owner.getByTestId("share-token")).toBeVisible({ timeout: 20_000 });
  const tokenText = (await owner.getByTestId("share-token").innerText()).trim();
  const shareUrl = tokenText.startsWith("http") ? tokenText : `${WEB}${tokenText}`;
  expect(shareUrl).toContain("/share/");

  // Anonymous visitor sees the shared roadmap read-only.
  await pub.goto(shareUrl);
  await expect(pub.getByTestId("shared-resource-title")).toContainText("Roadmap 2027", {
    timeout: 20_000,
  });

  // Revoke in the panel; the public page now reports unavailable.
  await owner.getByTestId("share-revoke").first().click();
  await expect(owner.getByTestId("share-link-item")).toHaveCount(0, { timeout: 20_000 });
  await pub.reload();
  await expect(pub.getByTestId("shared-resource-page")).toContainText("Link unavailable", {
    timeout: 20_000,
  });

  await ctxOwner.close();
  await ctxPublic.close();
});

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

test("collaboration preferences + focus mode: presence toggle persists, focus hides dashboard, Alt+C focuses composer (3.15.21)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const ownerEmail = `collabprefs-owner-${tag}@test.io`;

  const ctxOwner = await browser.newContext();
  const owner = await ctxOwner.newPage();
  await signupViaUi(owner, `Prefs Owner ${tag}`, ownerEmail);
  const ownerHeaders = await cookieHeader(ctxOwner);
  const ws = (await (
    await owner.request.post(`${API}/workspaces`, {
      headers: ownerHeaders,
      data: { name: `CollabPrefs WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await owner.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers: ownerHeaders,
      data: { name: `CollabPrefs Project ${tag}`, slug: `collabprefs-${tag}` },
    })
  ).json()) as { id: string };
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
    data: { documentType: "PRD", title: "Prefs PRD", content },
  });
  expect(created.ok()).toBeTruthy();

  const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;
  await openDocument(owner, projectUrl, /Prefs PRD/);

  // Dashboard renders recorded widgets. (Wave 5: dashboard is on the
  // Activity collab tab; preferences are on the Team tab.)
  await owner
    .getByRole("tablist", { name: /collaboration tabs/i })
    .getByRole("tab", { name: /^activity$/i })
    .click();
  await expect(owner.getByTestId("dashboard-my-tasks")).toBeVisible({ timeout: 20_000 });
  await expect(owner.getByTestId("dashboard-my-tasks-count")).toContainText("open", {
    timeout: 20_000,
  });

  // Presence visibility toggle persists server-side.
  await owner
    .getByRole("tablist", { name: /collaboration tabs/i })
    .getByRole("tab", { name: /^team$/i })
    .click();
  const toggle = owner.getByTestId("pref-presence-visible");
  await expect(toggle).toBeVisible({ timeout: 20_000 });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(toggle).not.toBeChecked();
  const prefsNow = await (
    await owner.request.get(`${API}/notifications/preferences`, { headers: ownerHeaders })
  ).json();
  expect(prefsNow.presenceVisible).toBe(false);
  await toggle.check();

  // Alt+C focuses the comment composer (Wave 5: handler switches to the
  // Comments tab first, so no manual scroll/activation is needed).
  await owner.keyboard.press("Alt+c");
  await expect(owner.getByTestId("collab-comment-input")).toBeFocused({ timeout: 10_000 });

  // Focus mode hides the dashboard slot but keeps discussion visible;
  // exiting restores the previously active tab (Activity here).
  await owner
    .getByRole("tablist", { name: /collaboration tabs/i })
    .getByRole("tab", { name: /^activity$/i })
    .click();
  await expect(owner.getByTestId("collab-dashboard-slot")).toBeVisible({ timeout: 20_000 });
  await owner.getByTestId("collab-focus-toggle").click();
  await expect(owner.getByTestId("collab-dashboard-slot")).toBeHidden({ timeout: 10_000 });
  await expect(owner.getByTestId("collab-comments-slot")).toBeVisible();
  await owner.getByTestId("collab-focus-toggle").click();
  await expect(owner.getByTestId("collab-dashboard-slot")).toBeVisible({ timeout: 10_000 });

  await ctxOwner.close();
});

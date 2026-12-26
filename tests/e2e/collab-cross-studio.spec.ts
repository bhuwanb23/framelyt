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

test("cross-studio: requirement entity tab gets unified discussion (3.15.22)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const ownerEmail = `collabxs-owner-${tag}@test.io`;
  const reqTitle = `XS Requirement ${tag}`;

  const ctxOwner = await browser.newContext();
  const owner = await ctxOwner.newPage();
  await signupViaUi(owner, `XS Owner ${tag}`, ownerEmail);
  const ownerHeaders = await cookieHeader(ctxOwner);
  const ws = (await (
    await owner.request.post(`${API}/workspaces`, {
      headers: ownerHeaders,
      data: { name: `CollabXS WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await owner.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers: ownerHeaders,
      data: { name: `CollabXS Project ${tag}`, slug: `collabxs-${tag}` },
    })
  ).json()) as { id: string };

  const reqRes = await owner.request.post(`${API}/projects/${proj.id}/requirements`, {
    headers: ownerHeaders,
    data: { title: reqTitle, description: "Cross-studio seeded requirement." },
  });
  expect(reqRes.ok(), await reqRes.text()).toBeTruthy();

  const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;
  await owner.goto(projectUrl);
  await expect(owner.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });

  // Open the requirement entity tab from the explorer.
  const item = owner
    .getByLabel(/project explorer/i)
    .getByText(reqTitle)
    .first();
  await expect(item).toBeVisible({ timeout: 60_000 });
  await item.click();

  // The collaboration panel now targets the REQUIREMENT entity:
  // post a comment from the Discussion slot.
  const input = owner.getByTestId("collab-comment-input");
  await expect(input).toBeVisible({ timeout: 30_000 });
  await input.fill("Entity tab discussion works");
  await owner.getByTestId("collab-comment-post").click();
  await expect(owner.getByTestId("collab-comment-item").first()).toContainText(
    "Entity tab discussion works",
    { timeout: 20_000 },
  );

  // Resolve-target sanity via API for the same entity.
  const reqList = await owner.request.get(`${API}/projects/${proj.id}/requirements`, {
    headers: ownerHeaders,
  });
  expect(reqList.ok()).toBeTruthy();

  await ctxOwner.close();
});

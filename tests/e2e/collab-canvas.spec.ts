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

test("collaborative canvas editing: two users sync elements live without reload (3.15.9)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const ownerEmail = `collabcan-owner-${tag}@test.io`;
  const memberEmail = `collabcan-member-${tag}@test.io`;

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
      data: { name: `CollabCanvas WS ${tag}` },
    })
  ).json()) as { id: string };
  const proj = (await (
    await owner.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers: ownerHeaders,
      data: { name: `CollabCanvas Project ${tag}`, slug: `collabcanvas-${tag}` },
    })
  ).json()) as { id: string };
  const addRes = await owner.request.post(`${API}/workspaces/${ws.id}/members`, {
    headers: ownerHeaders,
    data: { email: memberEmail, role: "member" },
  });
  expect(addRes.ok()).toBeTruthy();

  // Seed an (initially empty) canvas via API.
  const created = await owner.request.post(`${API}/projects/${proj.id}/canvases`, {
    headers: ownerHeaders,
    data: { title: "Collab Canvas", canvasType: "FREEFORM" },
  });
  expect(created.ok()).toBeTruthy();

  const projectUrl = `${WEB}/workspace/${ws.id}/projects/${proj.id}`;

  // Owner opens the canvas, spawns a shape, labels it.
  await owner.goto(projectUrl);
  await expect(owner.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const ownerCanvasItem = owner.getByRole("button", { name: /^Collab Canvas/ }).first();
  await expect(ownerCanvasItem).toBeVisible({ timeout: 60_000 });
  await ownerCanvasItem.click();
  await expect(owner.getByLabel("Canvas studio")).toBeVisible({ timeout: 30_000 });
  await expect(owner.getByLabel("Freeform canvas")).toBeVisible({ timeout: 20_000 });

  await owner.getByRole("button", { name: "Add shape" }).click();
  const ownerElement = owner.locator("[data-element-id]").first();
  await expect(ownerElement).toBeVisible({ timeout: 20_000 });

  // Spawned element is auto-selected; label it via the inspector.
  const ownerLabelInput = owner.getByLabel("Element content");
  await expect(ownerLabelInput).toBeVisible({ timeout: 20_000 });
  await ownerLabelInput.fill("AlphaNode");
  await expect(ownerElement).toContainText("AlphaNode", { timeout: 10_000 });

  // Member opens the same canvas and sees the live-created element.
  await member.goto(projectUrl);
  await expect(member.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const memberCanvasItem = member.getByRole("button", { name: /^Collab Canvas/ }).first();
  await expect(memberCanvasItem).toBeVisible({ timeout: 60_000 });
  await memberCanvasItem.click();
  await expect(member.getByLabel("Canvas studio")).toBeVisible({ timeout: 30_000 });
  const memberElement = member.locator("[data-element-id]").first();
  await expect(memberElement).toBeVisible({ timeout: 30_000 });
  await expect(memberElement).toContainText("AlphaNode", { timeout: 20_000 });

  // Presence: owner appears in the member's collaboration panel (3.15.7).
  await expect(member.getByTestId("presence-peer").first()).toBeVisible({
    timeout: 20_000,
  });

  // Member relabels the element; owner sees it WITHOUT reload.
  await memberElement.click();
  const memberLabelInput = member.getByLabel("Element content");
  await expect(memberLabelInput).toBeVisible({ timeout: 20_000 });
  await memberLabelInput.fill("AlphaNode BetaMarker");
  await expect(ownerElement).toContainText("BetaMarker", { timeout: 20_000 });

  // Peer selection ring: owner selects the element; member sees the
  // amber peer-selected rect (awareness-driven, 3.15.9). Deselect
  // first (click empty stage corner) so the select is a fresh change
  // broadcast via awareness while the member is present.
  await owner.getByLabel("Freeform canvas").click({ position: { x: 8, y: 8 } });
  await ownerElement.click();
  await expect(member.locator('[data-peer-selected="true"]').first()).toBeVisible({
    timeout: 20_000,
  });

  await ctxOwner.close();
  await ctxMember.close();
});

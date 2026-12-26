import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(page: Page): Promise<{ projectId: string; workspaceId: string }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Collab Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`collab-${tag}@test.io`);
  await page
    .getByLabel(/password/i)
    .first()
    .fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    "Content-Type": "application/json",
  };
  const ws = (await (
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Collab WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Collab Project ${tag}`, slug: `collab-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id };
}

test("collaboration: team panel creates team and issues an invitation from the IDE sidebar", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const tag = uniq();
  const { projectId, workspaceId } = await setupProject(page);
  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });

  // Team sidebar is native to the IDE (3.15.5).
  await expect(page.getByTestId("team-panel")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("collaboration-panel")).toBeVisible();

  // Create a team from the sidebar.
  await page.getByTestId("team-name-input").fill(`Core Team ${tag}`);
  await page.getByTestId("team-create-button").click();
  await expect(page.getByTestId("team-row")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("team-row").first()).toContainText(`Core Team ${tag}`);

  // Invite by email: token shown once, pending row appears.
  const inviteeEmail = `invitee-${tag}@test.io`;
  await page.getByTestId("team-invite-email").fill(inviteeEmail);
  await page.getByTestId("team-invite-button").click();
  await expect(page.getByTestId("invitation-token-output")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("invitation-token-output")).toContainText(/Invitation token/);
  await expect(page.getByTestId("invitation-row").first()).toContainText(inviteeEmail, {
    timeout: 15_000,
  });

  // The invitation really exists via the API (PENDING, token never listed).
  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = {
    Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
  };
  const list = (await (
    await page.request.get(`${API}/workspaces/${workspaceId}/invitations`, { headers })
  ).json()) as Array<{ email: string; status: string; token?: string }>;
  const row = list.find((i) => i.email === inviteeEmail);
  expect(row?.status).toBe("PENDING");
  expect(row?.token).toBeUndefined();
});

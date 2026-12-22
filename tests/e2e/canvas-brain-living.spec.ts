import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(
  page: Page,
): Promise<{ projectId: string; workspaceId: string; headers: Record<string, string> }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Brain Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`brain-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Brain WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Brain Project ${tag}`, slug: `brain-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id, headers };
}

test("3.6.11–3.6.12: link a node to a requirement; change flags it stale; AI refresh applies", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId, headers } = await setupProject(page);

  const entityRes = await request.post(`${API}/projects/${projectId}/entities`, {
    headers,
    data: {
      type: "REQUIREMENT",
      title: "Users must verify their email",
      payload: { statement: "Users must verify their email.", priority: "MUST" },
    },
  });
  expect(entityRes.ok()).toBeTruthy();
  const entityId = (await entityRes.json()).id as string;

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });

  // Create a flowchart, add a node, link it (PINNED) to the requirement.
  await page.getByRole("button", { name: "New diagram" }).click();
  await page.getByLabel("New canvas title").fill("Onboarding Flow");
  await page.getByRole("button", { name: "Create canvas" }).click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Add node" }).click();
  await expect(page.getByLabel(/Element node/)).toHaveCount(1, { timeout: 15_000 });
  await page.getByLabel("Product Brain entity").selectOption(entityId);
  await page.getByLabel("Link mode").selectOption("PINNED");
  await page.getByRole("button", { name: "Link entity" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /Saved revision/ })
      .first(),
  ).toBeVisible({ timeout: 20_000 });

  // The requirement changes: verification becomes optional (v1 -> v2).
  const bumped = await request.patch(`${API}/entities/${entityId}`, {
    headers,
    data: {
      payload: { statement: "Email verification is optional.", priority: "SHOULD" },
      expectedVersion: 1,
    },
  });
  expect(bumped.ok()).toBeTruthy();

  // Reopen: the pinned link now resolves stale with a Review affordance.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const staleBar = page.locator('div[aria-label="Stale links"]');
  await expect(staleBar).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: "Review stale links" }).click();
  const panel = page.getByLabel("AI canvas editing");
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await panel.getByRole("button", { name: "Preview stale correction" }).click();
  await expect(panel.getByLabel("Proposed operations")).toBeVisible({ timeout: 20_000 });
  await panel.getByRole("button", { name: "Apply AI changes" }).click();

  // Applied: node relabelled by the fake refresh and the stale bar clears.
  await expect(page.getByText(/Updated step \(fake ?AI refresh\)/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('div[aria-label="Stale links"]')).toHaveCount(0, { timeout: 20_000 });
});

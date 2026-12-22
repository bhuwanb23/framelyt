import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(page: Page): Promise<{
  projectId: string;
  workspaceId: string;
  headers: Record<string, string>;
}> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Template Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`templates-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Templates WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Templates Project ${tag}`, slug: `templates-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id, headers };
}

test("templates: gallery creates a user journey, node edit persists; unknown template rejected", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId, headers } = await setupProject(page);

  // Unknown template id → 400, nothing persisted.
  const bad = await request.post(`${API}/projects/${projectId}/canvases/from-template`, {
    headers,
    data: { templateId: "no-such-template", title: "Nope" },
  });
  expect(bad.status()).toBe(400);

  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });

  // Open the gallery from the Explorer and pick the user journey.
  await page.getByRole("button", { name: "From template" }).click();
  await expect(page.getByLabel("Canvas templates")).toBeVisible({ timeout: 10_000 });
  await expect(
    page.getByLabel("Canvas templates").getByRole("button", { name: /^Template / }),
  ).toHaveCount(12);
  await page.getByRole("button", { name: "Template User journey" }).click();
  await page.getByLabel("Template canvas title").fill("Journey Map");
  await page.getByRole("button", { name: "Create from template" }).click();

  // The instantiated canvas opens in the structured editor.
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/Element node/)).toHaveCount(6);
  await expect(page.getByLabel(/Connection/)).toHaveCount(5);

  // Edit the first node label in the inspector.
  await page
    .getByLabel(/Element node/)
    .first()
    .click();
  await page.getByLabel("Element content").fill("Discover deeply");
  await expect(
    page
      .getByLabel(/Element node/)
      .first()
      .getByText("Discover deeply"),
  ).toBeVisible({ timeout: 10_000 });

  // Autosave, reload, and confirm the edit + template graph survived.
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /Saved revision/ })
      .first(),
  ).toBeVisible({ timeout: 20_000 });
  await page.reload();
  const diagram = page.getByLabel("Structured diagram");
  if (!(await diagram.isVisible().catch(() => false))) {
    await page
      .getByRole("button", { name: /^Journey Map/ })
      .first()
      .click();
  }
  await expect(diagram).toBeVisible({ timeout: 20_000 });
  await expect(
    page
      .getByLabel(/Element node/)
      .first()
      .getByText("Discover deeply"),
  ).toBeVisible();
  await expect(page.getByLabel(/Element node/)).toHaveCount(6);
});

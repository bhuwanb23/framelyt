import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(page: Page): Promise<{ projectId: string; workspaceId: string }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Ai Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`aicanvas-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `AI WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `AI Project ${tag}`, slug: `ai-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id };
}

test("3.6.8–3.6.10: prompt-to-diagram, AI edit apply, selection-scoped preview", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { workspaceId, projectId } = await setupProject(page);
  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });

  // 3.6.8: generate from the Explorer; assumptions surface in preview.
  // getByLabel (aria-label) uniquely targets the canvas menu button; the
  // Explorer's pre-existing document "Generate with AI" button has no aria-label.
  await page.getByLabel("Generate with AI").click();
  const dialog = page.getByLabel("Generate diagram with AI");
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog
    .getByLabel("Diagram prompt")
    .fill("Create a user flow for booking a doctor appointment.");
  await dialog.getByLabel("Generated canvas title").fill("Booking Flow");
  await dialog.getByRole("button", { name: "Generate preview" }).click();
  await expect(dialog.getByLabel("Generation assumptions")).toBeVisible({ timeout: 20_000 });
  await dialog.getByRole("button", { name: "Create generated diagram" }).click();

  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/Element node/)).toHaveCount(6, { timeout: 15_000 });

  // 3.6.9: natural-language edit previews operations, then applies.
  await page.getByRole("button", { name: "Open AI edit panel" }).click();
  const panel = page.getByLabel("AI canvas editing");
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await panel.getByLabel("AI edit prompt").fill("Clarify the first step and add a follow-up");
  await panel.getByRole("button", { name: "Preview AI edit" }).click();
  await expect(panel.getByLabel("Proposed operations")).toBeVisible({ timeout: 20_000 });
  await panel.getByRole("button", { name: "Apply AI changes" }).click();

  await expect(page.getByLabel(/Element node/)).toHaveCount(7, { timeout: 20_000 });
  await expect(page.getByText("AI-added step")).toBeVisible({ timeout: 15_000 });

  // 3.6.10: selection chips appear and scope the next preview; rejecting
  // leaves the canvas untouched.
  await page
    .getByLabel(/Element node/)
    .first()
    .click();
  await page.getByRole("button", { name: "Open AI edit panel" }).click();
  await expect(panel.getByLabel("Selection context")).toBeVisible({ timeout: 10_000 });
  await panel.getByRole("button", { name: /Preset: Identify missing edge cases/ }).click();
  await panel.getByRole("button", { name: "Preview AI edit" }).click();
  await expect(panel.getByLabel("Proposed operations")).toBeVisible({ timeout: 20_000 });
  await panel.getByRole("button", { name: "Reject AI changes" }).click();
  await expect(page.getByLabel(/Element node/)).toHaveCount(7);
});

import { expect, test, type Page } from "@playwright/test";

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupProject(page: Page): Promise<{ projectId: string; workspaceId: string }> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Ide Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`ide-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Ide WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Ide Project ${tag}`, slug: `ide-${tag}` },
    })
  ).json()) as { id: string };
  return { projectId: proj.id, workspaceId: ws.id };
}

test("canvas IDE integration: explorer create, tabs, palette command, sidebar reveal, session restore", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { projectId, workspaceId } = await setupProject(page);
  await page.goto(`${WEB}/workspace/${workspaceId}/projects/${projectId}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });

  // Create a diagram from the Explorer (New diagram presets FLOWCHART).
  await page.getByRole("button", { name: "New diagram" }).click();
  await page.getByLabel("New canvas title").fill("Ide Flow");
  await expect(page.getByLabel("New canvas type")).toHaveValue("FLOWCHART");
  await page.getByRole("button", { name: "Create canvas" }).click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 20_000 });

  // Create a freeform canvas from the Explorer.
  await page.getByRole("button", { name: "New canvas" }).click();
  await page.getByLabel("New canvas title").fill("Ide Board");
  await expect(page.getByLabel("New canvas type")).toHaveValue("FREEFORM");
  await page.getByRole("button", { name: "Create canvas" }).click();
  await expect(page.getByLabel("Freeform canvas")).toBeVisible({ timeout: 20_000 });

  // Both canvases are open as tabs; switching shows each studio kind.
  await page.getByRole("tab", { name: /Ide Flow/ }).click();
  await expect(page.getByLabel("Structured diagram")).toBeVisible({ timeout: 10_000 });
  await page.getByRole("tab", { name: /Ide Board/ }).click();
  await expect(page.getByLabel("Freeform canvas")).toBeVisible({ timeout: 10_000 });

  // Command palette: canvas.create opens a fresh freeform canvas tab.
  await page.keyboard.press("Control+K");
  const paletteInput = page.getByPlaceholder(/Type a command or search/);
  await expect(paletteInput).toBeVisible({ timeout: 10_000 });
  await paletteInput.fill("create canvas");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Freeform canvas")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("tab", { name: /Untitled FREEFORM/ })).toBeVisible({
    timeout: 10_000,
  });

  // Sidebar Canvas nav reveals the (collapsed) Explorer canvas group.
  const canvasGroupHeader = page.locator('[data-explorer-group="Canvas"]');
  await canvasGroupHeader.click();
  await expect(canvasGroupHeader).toHaveAttribute("aria-expanded", "false");
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Canvas", exact: true })
    .click();
  await expect(canvasGroupHeader).toHaveAttribute("aria-expanded", "true", { timeout: 10_000 });
  await expect(page.getByRole("button", { name: /^Ide Board/ }).first()).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByRole("button", { name: /^Ide Flow/ }).first()).toBeVisible();

  // Reload: session restores tabs and the active canvas studio.
  await page.reload();
  await expect(page.getByRole("tab", { name: /Ide Flow/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("tab", { name: /Ide Board/ })).toBeVisible();
  await page.getByRole("tab", { name: /Ide Board/ }).click();
  const boardStudio = page.locator("section[aria-label='Canvas studio']", {
    hasText: "Ide Board",
  });
  await expect(boardStudio).toBeVisible({ timeout: 20_000 });
  await expect(boardStudio.getByLabel("Freeform canvas")).toBeVisible();
});

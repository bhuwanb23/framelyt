import { expect, test, type Page } from "@playwright/test";

// Wave 2 visual replacement: Documents chrome, new Strategy studio,
// Requirements frame + density toggle, Roadmaps explorer/items frame.

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupIde(page: Page): Promise<void> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Wave2 Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`wave2-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Wave2 WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Wave2 Project ${tag}`, slug: `wave2-${tag}` },
    })
  ).json()) as { id: string };
  await page.goto(`${WEB}/workspace/${ws.id}/projects/${proj.id}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
}

function featureNav(page: Page) {
  return page.getByRole("navigation", { name: /feature navigation/i });
}

test("documents: toolbar card, outline aside, selection pill", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  const explorer = page.getByLabel(/project explorer/i);
  await explorer.getByLabel(/new document type/i).selectOption("PRD");
  await explorer.getByRole("button", { name: /^new document$/i }).click();

  const editorBody = page.locator(".tiptap.document-body");
  await expect(editorBody).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/document formatting/i)).toBeVisible();
  await expect(page.getByLabel(/document outline/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /heading 1/i })).toBeVisible();

  await editorBody.click();
  await page.keyboard.type("Wave two polish.");
  await page.keyboard.press("Control+a");
  await expect(page.getByRole("button", { name: /bold selection/i })).toBeVisible({
    timeout: 10_000,
  });
});

test("strategy: summary counts, create narrative doc, add goal, decision log", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  await featureNav(page)
    .getByRole("button", { name: /^strategy$/i })
    .click();

  const summary = page.getByLabel(/strategy summary/i);
  await expect(summary).toBeVisible({ timeout: 20_000 });
  await expect(summary).toContainText(/0 strategy documents/i);
  await expect(page.getByLabel(/strategy narrative document/i)).toContainText(
    /no strategy document selected/i,
  );

  await page.getByLabel(/new strategy title/i).fill("North-star strategy");
  await page
    .getByLabel(/strategy navigator/i)
    .getByRole("button", { name: /^create$/i })
    .click();
  const titleInput = page.locator('input[id^="document-title-"]');
  await expect(titleInput).toBeVisible({ timeout: 20_000 });
  await expect(titleInput).toHaveValue(/north-star strategy/i);

  const goals = page.getByLabel(/linked okr goals/i);
  await page.getByLabel(/new goal title/i).fill("Grow weekly active teams");
  await page.getByRole("button", { name: /add goal/i }).click();
  await expect(goals).toContainText(/grow weekly active teams/i, { timeout: 20_000 });

  await expect(page.getByLabel(/decision log and evidence/i)).toBeVisible();
});

test("requirements: navigator frame, density toggle, workbench panels", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  await featureNav(page)
    .getByRole("button", { name: /^requirements$/i })
    .click();

  await expect(page.getByLabel(/requirements navigator/i)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/requirements workbench/i)).toBeVisible();

  await page.getByLabel(/requirement title/i).fill("Patients book appointments");
  await page
    .getByLabel(/requirement description/i)
    .fill("The system lets patients book an available slot.");
  await page.getByRole("button", { name: /create requirement/i }).click();
  await expect(page.getByText(/patients book appointments/i).first()).toBeVisible({
    timeout: 20_000,
  });

  const density = page.getByRole("button", { name: /toggle list density/i });
  await expect(density).toBeVisible();
  await expect(density).toHaveAttribute("aria-pressed", "false");
  await density.click();
  await expect(density).toHaveAttribute("aria-pressed", "true");
});

test("roadmaps: explorer frame, create roadmap + item, item editor", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  await featureNav(page)
    .getByRole("button", { name: /^roadmaps$/i })
    .click();

  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 20_000 });
  await explorer.getByLabel(/new roadmap title/i).fill("Wave2 Roadmap");
  await explorer.getByRole("button", { name: /create roadmap/i }).click();
  await expect(page.getByText(/created roadmap wave2 roadmap/i)).toBeVisible({
    timeout: 20_000,
  });

  const itemsRegion = page.getByLabel("Roadmap items", { exact: true });
  await itemsRegion.getByLabel(/new item title/i).fill("Booking initiative");
  await itemsRegion.getByRole("button", { name: /add item/i }).click();
  await expect(page.getByText(/added .*booking initiative/i)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Roadmap item editor", { exact: true })).toBeVisible();
});

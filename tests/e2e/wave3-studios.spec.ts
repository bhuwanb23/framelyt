import { expect, test, type Page } from "@playwright/test";

// Wave 3 visual replacement: Execution, Decisions, Presentations,
// Analytics frames tokenized with every flow preserved end-to-end.

const WEB = "http://localhost:3000";
const API = "http://localhost:4000/api/v1";
let seq = 0;
const uniq = () => `${Date.now()}-${seq++}`;

async function setupIde(page: Page): Promise<void> {
  const tag = uniq();
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).first().fill(`Wave3 Tester ${tag}`);
  await page.getByLabel(/email/i).first().fill(`wave3-${tag}@test.io`);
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
    await page.request.post(`${API}/workspaces`, { headers, data: { name: `Wave3 WS ${tag}` } })
  ).json()) as { id: string };
  const proj = (await (
    await page.request.post(`${API}/workspaces/${ws.id}/projects`, {
      headers,
      data: { name: `Wave3 Project ${tag}`, slug: `wave3-${tag}` },
    })
  ).json()) as { id: string };
  await page.goto(`${WEB}/workspace/${ws.id}/projects/${proj.id}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
}

function featureNav(page: Page) {
  return page.getByRole("navigation", { name: /feature navigation/i });
}

test("execution: explorer frame, create task, board view switch", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  await featureNav(page)
    .getByRole("button", { name: /^tasks$/i })
    .click();

  await expect(page.locator('[data-testid="execution-studio"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByLabel(/execution explorer/i)).toBeVisible();

  const tag = uniq();
  await page.locator('[data-testid="task-create-input"]').fill(`Wave3 task ${tag}`);
  await page.locator('[data-testid="task-create-button"]').click();
  await expect(page.getByText(`Wave3 task ${tag}`).first()).toBeVisible({ timeout: 20_000 });

  await page.locator('[data-testid="view-board"]').click();
  await expect(page.locator('[data-testid^="task-card-"]').first()).toBeVisible({
    timeout: 20_000,
  });
});

test("decisions: explorer frame, create decision, workbench opens", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  await featureNav(page)
    .getByRole("button", { name: /^decisions$/i })
    .click();

  await expect(page.getByLabel(/decision explorer/i)).toBeVisible({ timeout: 20_000 });
  const tag = uniq();
  await page
    .getByLabel(/decision title/i)
    .first()
    .fill(`Wave3 decision ${tag}`);
  await page.getByRole("button", { name: /create decision/i }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /created/i })
      .first(),
  ).toBeVisible({ timeout: 20_000 });

  await page
    .getByLabel(/decision explorer/i)
    .getByRole("button", { name: new RegExp(`wave3 decision ${tag}`, "i") })
    .first()
    .click();
  await expect(page.getByLabel(/decision workbench/i).first()).toBeVisible({ timeout: 20_000 });
});

test("presentations: slide navigator frame, create deck opens editor", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  await featureNav(page)
    .getByRole("button", { name: /^presentations$/i })
    .click();

  await expect(page.getByLabel(/slide navigator/i)).toBeVisible({ timeout: 20_000 });
  const tag = uniq();
  await page.getByLabel(/new presentation title/i).fill(`Wave3 deck ${tag}`);
  await page.getByRole("button", { name: /create presentation/i }).click();
  await expect(page.getByLabel(/slide editor/i)).toBeVisible({ timeout: 20_000 });
});

test("analytics: explorer frame, create metric appears in list", async ({ page }) => {
  test.setTimeout(180_000);
  await setupIde(page);
  await featureNav(page)
    .getByRole("button", { name: /^analytics$/i })
    .click();

  await expect(page.getByLabel(/analytics explorer/i)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(/analytics workbench/i)).toBeVisible();
  const tag = uniq();
  const createMetric = page.getByLabel(/create metric/i).first();
  await createMetric.getByLabel(/metric key/i).fill(`wave3_metric_${tag.replace(/-/g, "_")}`);
  await createMetric.getByLabel(/metric name/i).fill(`Wave3 metric ${tag}`);
  await createMetric.getByLabel(/metric definition/i).fill("count of wave3 events");
  await page.getByRole("button", { name: /create metric/i }).click();
  await expect(
    page.getByLabel(/analytics explorer/i).getByText(new RegExp(`wave3 metric ${tag}`, "i")),
  ).toBeVisible({ timeout: 20_000 });
});

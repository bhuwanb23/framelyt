import { expect, test } from "@playwright/test";

/**
 * 3.2.13: model registry in the panel.
 * The selector lists the configured test model with capability-aware
 * options; sending with it selected records a normal turn. The models
 * endpoint reports provider configured status (stubs unconfigured).
 */
test("chat models: selector offers configured test model and send works", async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const email = `chatmodels-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Model User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Model Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /model workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("StudyLoop");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("StudyLoop").first()).toBeVisible({ timeout: 15_000 });

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const modelsRes = await request.get("http://localhost:4000/api/v1/ai/models", { headers });
  expect(modelsRes.ok()).toBeTruthy();
  const modelsBody = await modelsRes.json();
  const testModel = (modelsBody.models ?? []).find(
    (m: { provider: string; id: string }) => m.provider === "test",
  );
  expect(testModel?.configured).toBe(true);
  expect(
    (modelsBody.providers ?? []).find((p: { id: string }) => p.id === "anthropic")?.configured,
  ).toBe(false);

  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible();

  const selector = panel.getByLabel(/model selector/i);
  await expect(selector).toBeVisible({ timeout: 20_000 });
  await expect(selector.getByRole("option", { name: /test model/i })).toHaveCount(1);

  await panel.getByLabel(/chat input/i).fill("Model selection smoke check");
  await panel.getByRole("button", { name: /^send$/i }).click();
  await expect(panel.getByText(/Model selection smoke check/).first()).toBeVisible({
    timeout: 30_000,
  });
});

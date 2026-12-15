import { expect, test } from "@playwright/test";

test("status center: run completes, failed run retries, job and diagnostics show", async ({
  page,
  request,
}) => {
  const email = `center-${Date.now()}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Center User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Center Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /center workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Center Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();

  // 0. 3.2.2: panel opens with the conversation area. Default mode is Ask,
  // so switch to Agent for the Stage 2 run path this test exercises.
  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel.getByRole("button", { name: "New chat", exact: true })).toBeVisible();
  await panel.getByRole("button", { name: /^agent$/i }).click();
  await panel.getByLabel(/chat input/i).fill("Find supporting research");
  await panel.getByRole("button", { name: /^send$/i }).click();
  await expect(panel.getByText(/Completed\./i)).toBeVisible({ timeout: 20_000 });

  await page.keyboard.press("Control+j");
  const bottom = page.getByRole("region", { name: /bottom panel/i });
  await expect(bottom).toBeVisible();
  await bottom.getByRole("tab", { name: /agent logs/i }).click();
  await expect(bottom.getByText(/completed/i).first()).toBeVisible({ timeout: 20_000 });

  // 2. Expand the run. Details show recorded events.
  await bottom
    .getByRole("button", { name: /^details$/i })
    .first()
    .click();
  await expect(
    bottom.getByText(/Running · Calling project\.read|project\.read/).first(),
  ).toBeVisible({ timeout: 20_000 });

  // 3. A failed run made through the API shows its error and can retry.
  const projectUrl = page.url();
  const match = projectUrl.match(/\/workspace\/([^/]+)\/projects\/([^/]+)/);
  expect(match).not.toBeNull();
  const projectId = match?.[2] ?? "";
  // Cookie header from the browser jar: the API fixture has no web login.
  const cookies = await page.context().cookies("http://localhost:4000");
  const cookieHeader = cookies.map((item) => `${item.name}=${item.value}`).join("; ");
  const failed = await request.post(
    `http://localhost:4000/api/v1/projects/${projectId}/agent-runs/async`,
    {
      headers: { Cookie: cookieHeader },
      data: {
        mode: "ASK",
        prompt: "Try a draft write in Ask mode",
        steps: [{ tool: "artifact.create_draft", input: { title: "Nope", content: "x" } }],
      },
    },
  );
  expect(failed.ok()).toBeTruthy();
  await bottom.getByRole("button", { name: /refresh activity/i }).click();
  await expect(bottom.getByText(/failed/i).first()).toBeVisible({ timeout: 20_000 });
  await bottom
    .getByRole("button", { name: /^details$/i })
    .first()
    .click();
  await expect(bottom.getByRole("button", { name: /retry as new run/i }).first()).toBeVisible({
    timeout: 20_000,
  });

  // 4. Background jobs: start the diagnostic ping and see it complete.
  await bottom.getByRole("tab", { name: /background jobs/i }).click();
  await bottom.getByRole("button", { name: /start diagnostic ping/i }).click();
  await expect(bottom.getByText(/diagnostic\.ping/i).first()).toBeVisible({ timeout: 20_000 });
  await expect(bottom.getByText(/completed/i).first()).toBeVisible({ timeout: 20_000 });

  // 5. Diagnostics: system health in plain words.
  await bottom.getByRole("tab", { name: /diagnostics/i }).click();
  await expect(bottom.getByText(/database: ok/i)).toBeVisible({ timeout: 20_000 });
  await expect(bottom.getByText(/queue:/i)).toBeVisible();

  // 6. Activity: pending approvals count and no crash with zero items.
  await bottom.getByRole("tab", { name: /activity history/i }).click();
  await expect(bottom.getByText(/pending approvals \(0\)/i)).toBeVisible({ timeout: 20_000 });
});

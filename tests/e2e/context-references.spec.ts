import { expect, test } from "@playwright/test";

/**
 * 3.2.7: context references and the inspector.
 * Attach a requirement with the @ quick chip, see it in the inspector with
 * token numbers and a source preview, remove it, re-attach and refresh,
 * then switch projects and prove the old project's context is gone.
 */
test("context references: attach, inspect, remove, refresh, and no leak across projects", async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const email = `ctxrefs-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Context Refs User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Context Refs Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /context refs workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("StudyLoop");
  await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/projects") && res.request().method() === "POST",
    ),
    page.getByRole("button", { name: /create project/i }).click(),
  ]);
  await expect(page.getByText("StudyLoop").first()).toBeVisible({ timeout: 15_000 });

  const wsMatch = page.url().match(/\/workspace\/([^/]+)/);
  const workspaceId = wsMatch?.[1] ?? "";
  const cookies = await page.context().cookies("http://localhost:4000");
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const api = async (method: string, path: string, body?: unknown) => {
    const res = await request.fetch(`http://localhost:4000/api/v1${path}`, {
      method,
      headers: { Cookie: cookieHeader, "Content-Type": "application/json" },
      data: body,
    });
    expect(res.ok(), `${method} ${path} -> ${res.status()}`).toBeTruthy();
    return res.json();
  };
  const wsProjects = await api("GET", `/workspaces/${workspaceId}/projects`);
  const list = Array.isArray(wsProjects)
    ? wsProjects
    : ((wsProjects as { projects?: { id: string; name: string }[] }).projects ?? []);
  const projectId = list.find((p: { name: string }) => p.name === "StudyLoop")?.id;
  expect(projectId).toBeTruthy();

  const requirement = await api("POST", `/projects/${projectId}/entities`, {
    type: "REQUIREMENT",
    title: "Remind students about due dates",
    payload: { statement: "Remind students about due dates every Sunday", priority: "MUST" },
  });
  await api("POST", `/projects/${projectId}/knowledge/ingest`, {
    sourceKind: "ENTITY",
    sourceId: requirement.id,
  });
  const other = await api("POST", `/workspaces/${workspaceId}/projects`, {
    name: "Other Project",
    status: "ACTIVE",
  });

  // The @ chips read the Product Brain entity list; wait for that fetch so
  // the click below cannot race the load (inspector renders either way).
  const entitiesLoaded = page.waitForResponse(
    (res) =>
      res.url().includes(`/projects/${projectId}/entities`) && res.request().method() === "GET",
    { timeout: 30_000 },
  );
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  await entitiesLoaded;

  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/CONTEXT INSPECTOR/)).toBeVisible({ timeout: 20_000 });

  // Attach the requirement through the @ quick chip. The chip reads the
  // asynchronously loaded brain entity list, so retry the click until the
  // list has landed (an early click only shows a "no requirements" note).
  const chip = panel.getByRole("button", { name: /Remind students about due dates/ });
  await expect
    .poll(
      async () => {
        await panel
          .getByRole("button", { name: "@Requirement" })
          .first()
          .click()
          .catch(() => undefined);
        return chip.count();
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);
  await expect(chip).toBeVisible({ timeout: 15_000 });

  // The inspector shows token usage and the attached source.
  await panel.getByRole("button", { name: /refresh context/i }).click();
  await expect(panel.getByText(/\d+ \/ \d+ tokens/).first()).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/SELECTED_ENTITY/).first()).toBeVisible({ timeout: 20_000 });

  // Removing the chip removes the reference.
  await chip.click();
  await expect(panel.getByRole("button", { name: /Remind students about due dates/ })).toHaveCount(
    0,
  );

  // Re-attach, then switch projects: nothing from StudyLoop may follow.
  await panel.getByRole("button", { name: "@Requirement" }).first().click();
  await expect(panel.getByRole("button", { name: /Remind students about due dates/ })).toBeVisible({
    timeout: 15_000,
  });

  await page.goto(`/workspace/${workspaceId}/projects/${other.id}`);
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const panel2 = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel2.getByText(/CONTEXT INSPECTOR/)).toBeVisible({ timeout: 20_000 });
  await panel2.getByRole("button", { name: /refresh context/i }).click();
  await expect(panel2.getByText(/\d+ \/ \d+ tokens/).first()).toBeVisible({ timeout: 20_000 });
  await expect(panel2.getByText(/Remind students about due dates/)).toHaveCount(0);
  await expect(panel2.getByRole("button", { name: /Remind students about due dates/ })).toHaveCount(
    0,
  );
});

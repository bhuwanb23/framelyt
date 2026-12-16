import { expect, test } from "@playwright/test";

/**
 * 3.2.10: agent workspace operations.
 * An agent run (via the API the panel's plan execution uses) proposes a
 * requirement with linked evidence and a research summary draft. Opening
 * the IDE afterwards, Ask must ground on the agent-created draft entity —
 * it is real project state in the correct project.
 */
test("workspace ops: agent-created draft requirement becomes Ask context", async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const email = `wsops3-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Ws Ops User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Ws Ops Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /ws ops workspace/i }).click();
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

  const source = await api("POST", `/projects/${projectId}/entities`, {
    type: "SOURCE",
    title: "Student interviews",
    payload: { kind: "INTERVIEW", origin: "5 interviews, Dec 2026" },
  });

  // The agent run: propose+evidence requirement, then a summary draft.
  const run = await api("POST", `/projects/${projectId}/agent-runs`, {
    mode: "AGENT",
    prompt: "Analyze interviews and propose the reminder requirement",
    steps: [
      {
        tool: "requirement.propose",
        input: {
          title: "Daily study reminder",
          statement: "Remind students about due dates every Sunday evening",
          priority: "MUST",
          sourceRefs: [
            {
              sourceId: source.id,
              sourceLocation: "Interview 3, minute 12",
              excerpt: "Students said Sunday reminders would help them plan.",
              verificationStatus: "SUPPORTED",
            },
          ],
        },
      },
      {
        tool: "research_summary.create_draft",
        input: {
          title: "Interview findings summary",
          content: "Students lose track of due dates across courses.",
          sourceRefs: [{ title: "Student interviews", excerpt: "Five interviews, Dec 2026." }],
        },
      },
    ],
  });
  expect(run.state).toBe("COMPLETED");
  expect(run.result.steps[0].output.entity.status).toBe("DRAFT");
  expect(run.result.steps[1].output.artifact.status).toBe("DRAFT");

  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();

  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible();
  await panel.getByLabel(/chat input/i).fill("What must we do about due dates?");
  await panel.getByRole("button", { name: /^send$/i }).click();

  // The agent-created draft entity is cited as a source in the live panel.
  await expect(
    panel.getByRole("button", { name: /open source daily study reminder/i }).first(),
  ).toBeVisible({ timeout: 30_000 });
});

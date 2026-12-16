import { expect, test } from "@playwright/test";

/**
 * 3.2.9: streaming responses over SSE.
 * Ask in the panel: the answer arrives via the stream path and persists.
 * Reload: the same single turn pair is restored from the server (recovery
 * without duplicate bubbles). Stop during generation restores the draft.
 */
test("streaming: streamed answer persists across reload without duplicates", async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const email = `stream3-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Stream User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Stream Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /stream workspace/i }).click();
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

  const decision = await api("POST", `/projects/${projectId}/entities`, {
    type: "DECISION",
    title: "Remove offline support",
    payload: {
      question: "Do we ship offline mode in the first release?",
      choice: "Remove offline support from the first release",
      rationale:
        "Mobile devices keep the latest timetable cached, so offline mode adds sync risk with no user gain.",
      decisionStatus: "ACCEPTED",
    },
  });
  await api("POST", `/projects/${projectId}/knowledge/ingest`, {
    sourceKind: "ENTITY",
    sourceId: decision.id,
  });

  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();

  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible();

  await panel.getByLabel(/chat input/i).fill("Why did we remove offline support?");
  await panel.getByRole("button", { name: /^send$/i }).click();

  // The streamed answer lands with its source chip and read-only line.
  await expect(
    panel.getByRole("button", { name: /open source remove offline support/i }).first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByText(/Read-only\. Ask cannot change project files\./)).toBeVisible({
    timeout: 20_000,
  });

  // Reload: exactly one user turn and one assistant answer come back.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const panelAfter = page.getByLabel(/ai assistant panel/i).first();
  await expect(
    panelAfter.getByRole("button", { name: /open source remove offline support/i }).first(),
  ).toBeVisible({ timeout: 30_000 });
  // Server truth: exactly one user turn and one assistant turn exist.
  const conversations = await api("GET", `/projects/${projectId}/conversations?limit=5`);
  const convoList = Array.isArray(conversations) ? conversations : conversations.conversations;
  expect(convoList.length).toBeGreaterThan(0);
  const detail = await api("GET", `/conversations/${convoList[0].id}`);
  expect(detail.messages).toHaveLength(2);
  expect(detail.messages[0].role).toBe("user");
  expect(detail.messages[1].role).toBe("assistant");
});

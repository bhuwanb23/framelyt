import { expect, test } from "@playwright/test";

/**
 * 3.2.3: polished chat in the IDE panel.
 * Ask answer renders markdown (**bold** + a fenced code block echoed by the
 * test provider), shows a source chip that opens its tab, Copy shows
 * "Copied", Edit loads the user text into the composer, Regenerate adds a
 * second answer, the @ menu attaches the current document, and the /
 * menu turns the draft into a Summarize prompt.
 */
test("chat interface: markdown, source chip, copy, edit, regenerate, @ and / menus", async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const email = `chatui-${stamp}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Chat UI User");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/);

  await page.getByLabel(/new workspace name/i).fill("Chat UI Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /chat ui workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Chat UI Project");
  await page.getByRole("button", { name: /create project/i }).click();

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
  const projectId = (wsProjects as { id: string; name: string }[]).find(
    (p) => p.name === "Chat UI Project",
  )?.id;
  expect(projectId).toBeTruthy();

  // Content setup through the API: a spec the chip must be able to open.
  const spec = await api("POST", `/projects/${projectId}/artifacts`, {
    type: "DOCUMENT",
    title: "Chat UI spec",
    contentFormat: "TEXT",
    content: "StudyLoop spec v1. Remind students about due dates.",
    status: "DRAFT",
  });

  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();

  // Open the spec so @CurrentDocument and the source chip have a real tab.
  const explorer = page.getByLabel(/project explorer/i).first();
  await explorer
    .getByRole("button", { name: /chat ui spec/i })
    .first()
    .click();
  await expect(page.getByRole("tab", { name: /chat ui spec/i })).toBeVisible({ timeout: 10_000 });

  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible();

  // Ask with markdown markers. The test provider echoes the last user turn,
  // so **bold** and the fenced block round-trip through the server.
  const prompt =
    "**Bold**?" +
    String.fromCharCode(10, 10) +
    "```ts" +
    String.fromCharCode(10) +
    "const due = 3;" +
    String.fromCharCode(10) +
    "```";
  await panel.getByLabel(/chat input/i).fill(prompt);
  await panel.getByRole("button", { name: /^send$/i }).click();

  // Bold rendered as <strong>, not literal ** markers in the answer body.
  await expect(panel.locator("strong", { hasText: "Bold" }).first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(panel.locator("pre code", { hasText: "const due = 3" }).first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(panel.getByText(/Thinking/)).toHaveCount(0);

  // Source chip for the open spec opens its tab (already open; still a button).
  const chip = panel.getByRole("button", { name: /open source chat ui spec/i }).first();
  await expect(chip).toBeVisible({ timeout: 20_000 });
  await chip.click();
  await expect(page.getByRole("tab", { name: /chat ui spec/i })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  // Copy response shows feedback.
  await panel
    .getByRole("button", { name: /copy response/i })
    .first()
    .click();
  await expect(panel.getByRole("button", { name: /^copied$/i }).first()).toBeVisible({
    timeout: 10_000,
  });

  // Edit loads the user text back into the composer (a new turn on resend;
  // history is not rewritten).
  await panel
    .getByRole("button", { name: /^edit message$/i })
    .first()
    .click();
  await expect(panel.getByLabel(/chat input/i)).toHaveValue(/\*\*Bold\*\*/);

  // Clear and use the @ menu: @CurrentDocument attaches the open spec.
  await panel.getByLabel(/chat input/i).fill("@");
  await expect(panel.getByRole("listbox", { name: /attach a reference/i })).toBeVisible({
    timeout: 10_000,
  });
  await panel
    .getByRole("option", { name: /@CurrentDocument/i })
    .first()
    .click();
  await expect(panel.getByRole("button", { name: /chat ui spec/i }).last()).toBeVisible({
    timeout: 10_000,
  });

  // Slash menu: /summarize turns the draft into a Summarize prompt.
  await panel.getByLabel(/chat input/i).fill("/summarize");
  await expect(panel.getByRole("listbox", { name: /chat commands/i })).toBeVisible({
    timeout: 10_000,
  });
  await panel
    .getByRole("option", { name: /\/summarize/i })
    .first()
    .click();
  await expect(panel.getByLabel(/chat input/i)).toHaveValue(/Summarize from my workspace sources/);

  // Send the summarize prompt, then Regenerate adds a second answer pair.
  await panel.getByRole("button", { name: /^send$/i }).click();
  await expect(panel.getByText(/Summarize from my workspace sources/i).first()).toBeVisible({
    timeout: 20_000,
  });
  await panel.getByRole("button", { name: /regenerate response/i }).click();
  await expect(panel.getByText(/Thinking/)).toHaveCount(0, { timeout: 20_000 });
  await expect(panel.getByRole("button", { name: /copy response/i })).toHaveCount(2, {
    timeout: 20_000,
  });

  // Model selector shows the real list (test model name, honestly fake).
  await expect(panel.getByLabel(/model selector/i)).toBeVisible();
  await expect(panel.getByLabel(/model selector/i)).toContainText(/test model/i);

  expect(spec.id).toBeTruthy();
});

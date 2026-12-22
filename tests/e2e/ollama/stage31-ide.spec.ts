import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 2 / Stage 3.1 (Ollama/MiMo validation): the IDE shell must boot and
 * behave normally with the real local model as the default provider — AI
 * panel present, MiMo offered by the live model selector, palette
 * open-AI-assistant reaches the model, palette artifact search unaffected.
 * Opt-in: $env:OLLAMA_E2E=1 pnpm exec playwright test tests/e2e/ollama/stage31-ide.spec.ts
 * Assertions are semantic (visibility, options, persisted non-empty
 * assistant text), never exact model prose.
 */
const API = "http://localhost:4000/api/v1";
const MODEL = "mimo-v2.6:9b";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const res = await fetch("http://localhost:11434/api/tags", {
    signal: AbortSignal.timeout(10_000),
  });
  expect(res.ok, "Ollama must be reachable on :11434").toBeTruthy();
  const body = (await res.json()) as { models?: Array<{ name: string }> };
  expect((body.models ?? []).map((m) => m.name)).toContain(MODEL);
});

async function apiHeaders(page: Page): Promise<Record<string, string>> {
  const cookies = await page.context().cookies("http://localhost:4000");
  return { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
}

/** Poll the persisted conversation until the assistant turn has text. */
async function expectAssistantAnswer(page: Page, projectId: string): Promise<string> {
  const headers = await apiHeaders(page);
  let answer = "";
  await expect
    .poll(
      async () => {
        const listRes = await page.request.get(`${API}/projects/${projectId}/conversations`, {
          headers,
        });
        const listBody = (await listRes.json()) as
          Array<{ id: string }> | { conversations?: Array<{ id: string }> };
        const convoId = (Array.isArray(listBody) ? listBody : listBody.conversations)?.[0]?.id;
        if (!convoId) return 0;
        const detailRes = await page.request.get(`${API}/conversations/${convoId}`, { headers });
        const detail = (await detailRes.json()) as {
          messages?: Array<{ role: string; content: string }>;
        };
        const assistant = [...(detail.messages ?? [])]
          .reverse()
          .find((m) => m.role === "assistant");
        answer = assistant?.content ?? "";
        return answer.trim().length;
      },
      { timeout: 300_000, intervals: [2_000] },
    )
    .toBeGreaterThan(0);
  return answer;
}

test("3.1 shell on MiMo: boot, selector, palette Ask-AI, palette search", async ({ page }) => {
  test.setTimeout(900_000);
  const stamp = Date.now();

  // Register -> workspace -> project -> Open IDE (smoke.spec pattern).
  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel(/name/i).fill("Ide Tester");
  await page.getByLabel(/email/i).fill(`ollama31-${stamp}@example.com`);
  await page.getByLabel(/password/i).fill("TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/workspace/, { timeout: 20_000 });

  await page.getByLabel(/new workspace name/i).fill("Ollama31 Workspace");
  await page.getByRole("button", { name: /create workspace/i }).click();
  await page.getByRole("link", { name: /ollama31 workspace/i }).click();
  await page.getByLabel(/new project name/i).fill("Ollama31 Project");
  await page.getByRole("button", { name: /create project/i }).click();
  await page.getByRole("link", { name: /open ide/i }).click();
  await expect(page).toHaveURL(/\/projects\//);
  const projectMatch = page.url().match(/\/projects\/([^/]+)/);
  const projectId = projectMatch?.[1] ?? "";
  expect(projectId).toBeTruthy();

  // Shell landmarks with the real-provider boot.
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const panel = page.getByLabel(/ai assistant panel/i).first();
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel(/status bar/i).first()).toBeVisible();

  // Live model selector offers MiMo from the Ollama registry.
  const selector = panel.getByLabel(/model selector/i);
  await expect(selector).toBeVisible({ timeout: 20_000 });
  await expect(selector.getByRole("option", { name: /mimo-v2\.6:9b/i })).toHaveCount(1, {
    timeout: 20_000,
  });

  // Create a plain artifact (model-independent) for the palette jump below.
  await page.getByLabel(/artifact title/i).fill("Ollama Spec");
  await page.getByLabel(/artifact content/i).fill("Shell validation body.");
  await page.getByRole("button", { name: /create artifact/i }).click();
  await expect(
    page
      .getByLabel(/project explorer/i)
      .getByRole("button", { name: /ollama spec/i })
      .first(),
  ).toBeVisible({ timeout: 20_000 });

  // Hide the panel from the top bar, reopen it via the command palette.
  await page.getByRole("button", { name: /hide ai panel/i }).click();
  await expect(page.getByRole("button", { name: /show ai panel/i })).toBeVisible({
    timeout: 15_000,
  });
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: /command palette/i });
  await expect(palette).toBeVisible({ timeout: 15_000 });
  await palette.getByLabel(/search commands/i).fill("open ai assistant");
  await palette.getByRole("option", { name: /open ai assistant/i }).click();
  await expect(panel).toBeVisible({ timeout: 20_000 });

  // Ask-AI round trip through the panel reaches the real model.
  const prompt = "In one short sentence, what is this project about?";
  await panel.getByLabel(/chat input/i).fill(prompt);
  await panel.getByRole("button", { name: /^send$/i }).click();
  await expect(
    panel
      .getByLabel(/chat messages/i)
      .getByText(prompt)
      .first(),
  ).toBeVisible({
    timeout: 30_000,
  });
  const answer = await expectAssistantAnswer(page, projectId);
  expect(answer.trim().length).toBeGreaterThan(0);

  // Palette artifact search still works under the real-provider boot.
  await page.keyboard.press("Control+k");
  await expect(palette).toBeVisible({ timeout: 15_000 });
  await palette.getByLabel(/search commands/i).fill("ollama spec");
  await expect(palette.getByRole("option", { name: /open artifact: ollama spec/i })).toBeVisible({
    timeout: 15_000,
  });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: /ollama spec/i })).toBeVisible({ timeout: 20_000 });
});

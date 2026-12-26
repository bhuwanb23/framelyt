import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.10: AI slide editing — malformed ops rejected whole
 * (API), instruction-driven title change + METRIC addition through
 * the studio AI-edit panel, undo restores the pre-edit slide.
 */

async function fillSettled(locator: ReturnType<Page["getByLabel"]>, value: string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await locator.fill(value);
    try {
      await expect(locator).toHaveValue(value, { timeout: 5_000 });
      return;
    } catch {
      // Hydration reset the value; refill.
    }
  }
  await expect(locator).toHaveValue(value, { timeout: 15_000 });
}

const API = "http://localhost:4000/api/v1";

type Json = Record<string, unknown>;

async function readJson(res: {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
}): Promise<Json> {
  const body = (await res.json()) as Json;
  expect(res.ok(), JSON.stringify(body)).toBeTruthy();
  return body;
}

test("AI slide edit: typed ops apply atomically, undo restores", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-edit-ai-${stamp}@example.com`;
  const wsName = `PresEditAI WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "AI Edit User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "AI Edit Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("AI Edit Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const requirement = await readJson(
    await request.post(`${API}/projects/${projectId}/requirements`, {
      headers,
      data: {
        title: "Patient can book appointments",
        description: "Patients book an available slot and see a confirmation.",
      },
    }),
  );
  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "AI edit deck" },
    }),
  );
  const deckId = deck.id as string;

  // Seed the slide through generation so it carries a stamped
  // requirement reference (the fake editor binds METRIC to it).
  const outline = {
    title: "Kickoff",
    goal: "Kickoff review",
    audience: null,
    sections: [
      {
        id: "section-1",
        title: "Opening",
        slides: [
          {
            id: "slide-1",
            title: "Old title",
            intent: "Body copy stays",
            talkingPoints: [],
            suggestedLayoutId: "TITLE_CONTENT",
            evidenceEntityIds: [requirement.id],
          },
        ],
      },
    ],
  };
  const generated = await readJson(
    await request.post(`${API}/presentations/${deckId}/generate-slides`, {
      headers,
      data: { outline },
    }),
  );
  const slideId = (generated.slides as Array<{ slideId: string }>)[0]?.slideId ?? "";
  expect(slideId).toBeTruthy();
  const slide = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
  expect(slide.references).toHaveLength(1);

  // Malformed ops are rejected whole: nothing is written.
  const malformed = await request.post(`${API}/presentations/${deckId}/slides/${slideId}/ai-edit`, {
    headers,
    data: { instruction: "MALFORMED_OP please break this slide" },
  });
  expect(malformed.status()).toBe(400);
  const afterMalformed = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
  expect((afterMalformed.elements as unknown[]).length).toBe(2);
  expect(afterMalformed.version).toBe(slide.version);

  // Studio AI-edit panel: rename title + add metric element.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });
  const stage = page.getByLabel("Slide editor");
  await expect(stage).toContainText("Old title");

  await fillSettled(
    page.getByLabel("AI edit instruction"),
    "Change the title to Launch Narrative and add a metric element",
  );
  await page.getByRole("button", { name: "Apply AI edit", exact: true }).click();
  await expect(stage).toContainText("Launch Narrative", { timeout: 20_000 });

  const afterEdit = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
  const elements = afterEdit.elements as Array<{ id: string; kind: string; entityId?: string }>;
  expect(elements.length).toBe(3);
  const metric = elements.find((e) => e.kind === "METRIC");
  expect(metric?.entityId).toBe(requirement.id);

  // Undo restores the pre-edit slide.
  await page.getByRole("button", { name: "Undo AI edit", exact: true }).click();
  await expect(stage).toContainText("Old title", { timeout: 20_000 });
  const afterUndo = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
  expect((afterUndo.elements as unknown[]).length).toBe(2);
});

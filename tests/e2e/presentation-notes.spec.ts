import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.15: speaker notes — grounded per-slide notes for a
 * five-minute executive review, timing readout, Q&A + checklist,
 * persistence into slide notes, and rejection when the model
 * misses a slide (MISS_SLIDE bait via deck title).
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

function textEl(id: string, text: string, y: number): Json {
  return { id, kind: "TEXT", text, x: 64, y, width: 900, height: 90, fontSize: 32 };
}

test("speaker notes: five-minute executive notes grounded per slide", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-notes-${stamp}@example.com`;
  const wsName = `PresNotes WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Notes User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Notes Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Notes Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Exec review deck" },
    }),
  );
  const deckId = deck.id as string;
  const slideA = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: {
        expectedVersion: deck.version,
        elements: [textEl("t-1", "Problem: booking friction", 60)],
      },
    }),
  );
  const deckAfterA = await readJson(
    await request.get(`${API}/presentations/${deckId}`, { headers }),
  );
  const slideB = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: {
        expectedVersion: deckAfterA.version,
        elements: [textEl("t-2", "Proposal: one-minute booking", 60)],
      },
    }),
  );

  // API generation: every slide addressed, timings sum, pack present.
  const notes = await readJson(
    await request.post(`${API}/presentations/${deckId}/speaker-notes`, {
      headers,
      data: { audience: "Executives", durationMinutes: 5 },
    }),
  );
  const timings = notes.slides as Array<{ slideId: string; seconds: number }>;
  expect(timings.map((t) => t.slideId).sort()).toEqual([slideA.id, slideB.id].sort());
  expect(notes.totalSeconds).toBe(timings.reduce((sum, t) => sum + t.seconds, 0));
  expect(notes.targetSeconds).toBe(300);
  expect(String(notes.executiveSummary).length).toBeGreaterThan(0);
  expect(Array.isArray(notes.qaPairs)).toBeTruthy();
  expect(Array.isArray(notes.rehearsalChecklist)).toBeTruthy();

  // Notes persisted onto the slides themselves.
  const freshSlide = await readJson(await request.get(`${API}/slides/${slideA.id}`, { headers }));
  expect(String(freshSlide.speakerNotes)).toContain("Speaker notes for slide");

  // Studio panel: generate for the exec deck and see timings + Q&A.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const panel = page.getByLabel("AI speaker notes");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await fillSettled(page.getByLabel("Notes audience"), "Executives");
  await fillSettled(page.getByLabel("Notes duration minutes"), "5");
  await panel.getByRole("button", { name: "Generate speaker notes", exact: true }).click();

  await expect(panel.getByLabel("Notes timing")).toContainText("of 5m 0s target", {
    timeout: 30_000,
  });
  await expect(panel).toContainText("Likely Q&A");
  await expect(panel).toContainText("Rehearsal checklist");

  // Bait deck (created last so it never hijacks studio auto-select):
  // model misses a slide → rejected wholesale.
  const baitDeck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "MISS_SLIDE bait deck" },
    }),
  );
  const baitDeckId = baitDeck.id as string;
  await readJson(
    await request.post(`${API}/presentations/${baitDeckId}/slides`, {
      headers,
      data: { expectedVersion: baitDeck.version, elements: [textEl("b-1", "One", 60)] },
    }),
  );
  const baitDeckNow = await readJson(
    await request.get(`${API}/presentations/${baitDeckId}`, { headers }),
  );
  await readJson(
    await request.post(`${API}/presentations/${baitDeckId}/slides`, {
      headers,
      data: { expectedVersion: baitDeckNow.version, elements: [textEl("b-2", "Two", 60)] },
    }),
  );
  const baited = await request.post(`${API}/presentations/${baitDeckId}/speaker-notes`, {
    headers,
    data: {},
  });
  expect(baited.status()).toBe(400);
});

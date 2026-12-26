import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.9: AI slide generation — outline → validated slides
 * (section-scoped), reference stamping at captured versions,
 * idempotent replay by generation key, regeneration replaces in
 * place, out-of-bounds and fabricated citations rejected.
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

interface GenSlideResult {
  outlineSlideId: string;
  slideId: string;
  status: string;
}

test("slide generation: section-scoped, stamped, idempotent, validated", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-gen-${stamp}@example.com`;
  const wsName = `PresGen WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Generate User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Generate Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Generate Project").first()).toBeVisible({ timeout: 15_000 });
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
      data: { title: "Generation deck" },
    }),
  );
  const deckId = deck.id as string;

  const outline = await readJson(
    await request.post(`${API}/presentations/${deckId}/narrative-outline`, {
      headers,
      data: {
        goal: "Quarterly review for the leadership team",
        slideCount: 4,
        requirementIds: [requirement.id],
      },
    }),
  );

  // Generate section-1 only.
  const gen1 = await readJson(
    await request.post(`${API}/presentations/${deckId}/generate-slides`, {
      headers,
      data: { outline, sectionId: "section-1", generationKey: "e2e-key-1" },
    }),
  );
  const gen1Slides = gen1.slides as GenSlideResult[];
  expect(gen1Slides).toHaveLength(2);
  expect(gen1Slides.every((s) => s.status === "created")).toBeTruthy();
  expect(gen1.deckVersion).toBe((deck.version as number) + 1);

  const afterGen1 = await readJson(
    await request.get(`${API}/presentations/${deckId}`, { headers }),
  );
  expect((afterGen1.slideIds as string[]).length).toBe(2);

  // Reference stamped at capture version on the citing slide.
  const citing = await readJson(
    await request.get(`${API}/slides/${gen1Slides[1]?.slideId}`, { headers }),
  );
  const refs = citing.references as Array<{
    entityId: string;
    entityType: string;
    capturedVersion: number;
  }>;
  expect(refs).toHaveLength(1);
  expect(refs[0]?.entityId).toBe(requirement.id);
  expect(refs[0]?.capturedVersion).toBe(requirement.version);
  const texts = (citing.elements as Array<{ text?: string }>).map((e) => e.text ?? "");
  expect(texts.some((t) => t.includes("Patient can book"))).toBeTruthy();

  // Idempotent replay: same key + section returns existing slides.
  const replay = await readJson(
    await request.post(`${API}/presentations/${deckId}/generate-slides`, {
      headers,
      data: { outline, sectionId: "section-1", generationKey: "e2e-key-1" },
    }),
  );
  const replaySlides = replay.slides as GenSlideResult[];
  expect(replaySlides.every((s) => s.status === "existing")).toBeTruthy();
  expect(replaySlides.map((s) => s.slideId).sort()).toEqual(
    gen1Slides.map((s) => s.slideId).sort(),
  );
  expect(replay.deckVersion).toBe(afterGen1.version);

  // Generate the other section: appends, section-1 untouched.
  const gen2 = await readJson(
    await request.post(`${API}/presentations/${deckId}/generate-slides`, {
      headers,
      data: { outline, sectionId: "section-2" },
    }),
  );
  expect((gen2.slides as GenSlideResult[]).every((s) => s.status === "created")).toBeTruthy();
  const afterGen2 = await readJson(
    await request.get(`${API}/presentations/${deckId}`, { headers }),
  );
  expect((afterGen2.slideIds as string[]).length).toBe(4);

  // Regenerate section-1 without a key: replaced in place, no dupes.
  const regen = await readJson(
    await request.post(`${API}/presentations/${deckId}/generate-slides`, {
      headers,
      data: { outline, sectionId: "section-1" },
    }),
  );
  expect((regen.slides as GenSlideResult[]).every((s) => s.status === "replaced")).toBeTruthy();
  expect((regen.slides as GenSlideResult[]).map((s) => s.slideId).sort()).toEqual(
    gen1Slides.map((s) => s.slideId).sort(),
  );

  // Out-of-bounds generated elements are rejected.
  const oobOutline = {
    title: "Bad deck",
    goal: "Bad",
    audience: null,
    sections: [
      {
        id: "s1",
        title: "S",
        slides: [
          {
            id: "slide-x",
            title: "FORCE_OUT_OF_BOUNDS slide",
            intent: "boom",
            talkingPoints: [],
            suggestedLayoutId: "TITLE_CONTENT",
            evidenceEntityIds: [],
          },
        ],
      },
    ],
  };
  const oob = await request.post(`${API}/presentations/${deckId}/generate-slides`, {
    headers,
    data: { outline: oobOutline },
  });
  expect(oob.status()).toBe(400);

  // Fabricated evidence ids are rejected before generation.
  const fabOutline = {
    ...oobOutline,
    sections: [
      {
        id: "s1",
        title: "S",
        slides: [
          {
            id: "slide-y",
            title: "Fine title",
            intent: "fine",
            talkingPoints: [],
            suggestedLayoutId: "TITLE_CONTENT",
            evidenceEntityIds: ["nope-123"],
          },
        ],
      },
    ],
  };
  const fab = await request.post(`${API}/presentations/${deckId}/generate-slides`, {
    headers,
    data: { outline: fabOutline },
  });
  expect(fab.status()).toBe(400);

  // Studio smoke: generated deck renders in the stage.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Slide editor")).toContainText("Quarterly review", {
    timeout: 15_000,
  });
});

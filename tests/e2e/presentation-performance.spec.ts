import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.23: seeded-deck benchmarks vs blueprint targets
 * (open <2s, save <1s, diff <1s, 20-slide PPTX/PDF <15s) with
 * generous local-machine bounds. Timings are logged for the
 * wave record; assertions use the blueprint numbers directly
 * except the bulk-seed/export-completion waits, which allow
 * polling headroom.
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
type Hdrs = { Cookie: string };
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

const slideElements = (i: number, heavy: boolean) => [
  { id: `t-${i}`, kind: "TEXT", text: `Slide ${i} heading`, x: 60, y: 50, width: 900, height: 80 },
  {
    id: `b-${i}`,
    kind: "TEXT",
    text: `Body copy for slide ${i} with supporting detail.`,
    x: 60,
    y: 160,
    width: 800,
    height: 120,
  },
  heavy
    ? {
        id: `c-${i}`,
        kind: "CHART",
        chartType: "BAR",
        title: `Chart ${i}`,
        x: 60,
        y: 320,
        width: 560,
        height: 300,
        data: { labels: ["Q1", "Q2", "Q3", "Q4"], values: [3, 7, 5, 9] },
      }
    : { id: `s-${i}`, kind: "SHAPE", shape: "RECT", x: 60, y: 320, width: 300, height: 160 },
];

test("performance: seeded 5/20/50/100-slide decks vs blueprint targets", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `pres-perf-${stamp}@example.com`;
  const wsName = `PresPerf WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Perf User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Perf Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Perf Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const seedDeck = async (title: string, count: number, heavy: boolean): Promise<string> => {
    const deck = await readJson(
      await request.post(`${API}/projects/${projectId}/presentations`, {
        headers: owner,
        data: { title },
      }),
    );
    const deckId = deck.id as string;
    let version = deck.version as number;
    for (let i = 0; i < count; i++) {
      const res = await request.post(`${API}/presentations/${deckId}/slides`, {
        headers: owner,
        data: { expectedVersion: version, elements: slideElements(i, heavy) },
      });
      expect(res.ok(), `seed ${title} slide ${i}: ${await res.text()}`).toBeTruthy();
      version += 1;
    }
    return deckId;
  };

  const timed = async <T>(label: string, fn: () => Promise<T>): Promise<{ ms: number; out: T }> => {
    const start = performance.now();
    const out = await fn();
    const ms = Math.round(performance.now() - start);
    console.log(`[perf] ${label}: ${ms}ms`);
    return { ms, out };
  };

  const exportElapsed = async (deckId: string, format: string): Promise<number> => {
    const start = performance.now();
    const created = await readJson(
      await request.post(`${API}/presentations/${deckId}/exports`, {
        headers: owner,
        data: { format },
      }),
    );
    const jobId = created.id as string;
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API}/presentations/${deckId}/exports/${jobId}`, {
            headers: owner,
          });
          const body = JSON.parse(await res.text()) as { status: string };
          return body.status;
        },
        { timeout: 120_000 },
      )
      .toBe("COMPLETED");
    const ms = Math.round(performance.now() - start);
    console.log(`[perf] export ${format} (${deckId.slice(-4)}): ${ms}ms`);
    return ms;
  };

  // Seed the size ladder (20-slide deck is chart-heavy).
  const seedStart = performance.now();
  const deck5 = await seedDeck("Perf 5", 5, false);
  const deck20 = await seedDeck("Perf 20 chart-heavy", 20, true);
  const deck50 = await seedDeck("Perf 50", 50, false);
  const deck100 = await seedDeck("Perf 100", 100, false);
  console.log(`[perf] seed 175 slides total: ${Math.round(performance.now() - seedStart)}ms`);

  // Open-path targets: deck fetch + slide list < 2s even at 100 slides.
  const openDeck = await timed("GET deck100", () =>
    request.get(`${API}/presentations/${deck100}`, { headers: owner }),
  );
  expect(openDeck.out.ok()).toBeTruthy();
  expect(openDeck.ms).toBeLessThan(2000);

  const listSlides = await timed("GET slides100", () =>
    request.get(`${API}/presentations/${deck100}/slides`, { headers: owner }),
  );
  expect(listSlides.ms).toBeLessThan(2000);

  const deck100Json = JSON.parse(await openDeck.out.text()) as { slideIds: string[] };
  const firstSlideId = deck100Json.slideIds[0] as string;
  const getOne = await timed("GET one slide of 100", () =>
    request.get(`${API}/slides/${firstSlideId}`, { headers: owner }),
  );
  expect(getOne.ms).toBeLessThan(1000);

  // Save target: single slide update < 1s.
  const slideJson = JSON.parse(await getOne.out.text()) as { version: number };
  const save = await timed("PATCH slide save", () =>
    request.patch(`${API}/slides/${firstSlideId}`, {
      headers: owner,
      data: { expectedVersion: slideJson.version, speakerNotes: "perf timed save" },
    }),
  );
  expect(save.out.ok(), await save.out.text()).toBeTruthy();
  expect(save.ms).toBeLessThan(1000);

  // Diff target: v1 -> v30 across 30 revisions < 1s.
  const diff = await timed("GET diff v1..v30 (of 100)", () =>
    request.get(`${API}/presentations/${deck100}/diff?fromVersion=1&toVersion=30`, {
      headers: owner,
    }),
  );
  expect(diff.out.ok()).toBeTruthy();
  expect(diff.ms).toBeLessThan(1000);

  // Export targets: 20-slide chart-heavy PPTX/PDF < 15s each;
  // 100-slide JSON completes with generous polling headroom.
  expect(await exportElapsed(deck20, "PPTX")).toBeLessThan(15_000);
  expect(await exportElapsed(deck20, "PDF")).toBeLessThan(15_000);
  expect(await exportElapsed(deck100, "JSON")).toBeLessThan(60_000);
  expect(await exportElapsed(deck5, "PNG")).toBeLessThan(60_000);
});

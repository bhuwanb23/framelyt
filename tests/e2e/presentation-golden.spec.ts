import { execSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.24: golden SaaS-CRM scenario — the full 13-step
 * presentation lifecycle (convert → outline → generate →
 * evidence → style → notes → quality → living refresh →
 * review/publish → export fidelity → share) plus seeded
 * quality-dataset metric assertions (schema validity,
 * reference validity, stale detection, unauthorized = 0).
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

async function signupViaApi(name: string, email: string): Promise<Hdrs> {
  const ctx = await pwRequest.newContext();
  try {
    const res = await ctx.post(`${API}/auth/sign-up/email`, {
      data: { name, email, password: "TestPass123!" },
    });
    expect([200, 201], `signup ${email}`).toContain(res.status());
    const setCookie = res.headers()["set-cookie"] ?? "";
    const Cookie = setCookie
      .split(/,(?=\s*[^;]+?=)/)
      .map((c) => c.split(";")[0]!.trim())
      .filter(Boolean)
      .join("; ");
    expect(Cookie).toBeTruthy();
    return { Cookie };
  } finally {
    await ctx.dispose();
  }
}

async function readJson(res: {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
}): Promise<Json> {
  const body = (await res.json()) as Json;
  expect(res.ok(), JSON.stringify(body)).toBeTruthy();
  return body;
}

function pmDoc(headingsAndParas: Array<{ heading?: string; text: string }>): string {
  const content = headingsAndParas.flatMap((item, i) => {
    const nodes: unknown[] = [];
    if (item.heading) {
      nodes.push({
        type: "heading",
        attrs: { level: 1, id: `h-${i}` },
        content: [{ type: "text", text: item.heading }],
      });
    }
    nodes.push({
      type: "paragraph",
      attrs: { id: `p-${i}` },
      content: [{ type: "text", text: item.text }],
    });
    return nodes;
  });
  return JSON.stringify({ type: "doc", content });
}

test("golden: SaaS CRM 13-step lifecycle + dataset metrics", async ({ page, request }) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `pres-golden-${stamp}@example.com`;
  const wsName = `PresGolden WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Golden User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "SaaS CRM Launch");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("SaaS CRM Launch").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const outsider = await signupViaApi("Golden Outsider", `pres-golden-out-${stamp}@example.com`);
  const anon = await pwRequest.newContext();

  // Step 1 (above): workspace + project. Step 2: source material.
  const requirement = await readJson(
    await request.post(`${API}/projects/${projectId}/requirements`, {
      headers: owner,
      data: {
        title: "One-click CRM onboarding",
        description: "New tenants import contacts and invite teammates in under five minutes.",
      },
    }),
  );
  const prd = await readJson(
    await request.post(`${API}/projects/${projectId}/documents`, {
      headers: owner,
      data: {
        documentType: "PRD",
        title: "Acme CRM Launch PRD",
        content: pmDoc([
          {
            heading: "Problem",
            text: "Mid-market sales teams juggle three tools to track pipeline.",
          },
          { heading: "Proposal", text: "Acme CRM unifies pipeline, outreach, and forecasting." },
          { heading: "Pricing", text: "Per-seat pricing starting at $29 with annual discounts." },
          { heading: "Roadmap", text: "GA in Q3, mobile GA in Q4, AINow forecasting next year." },
        ]),
      },
    }),
  );

  // Step 3: convert the PRD into a deck.
  const converted = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations/from-document`, {
      headers: owner,
      data: { documentId: prd.id, audience: "Execs" },
    }),
  );
  const deck = converted.deck as Json;
  const deckId = deck.id as string;
  expect(deck.title as string).toContain("Acme CRM Launch PRD");
  expect(deck.sourceDocumentId).toBeTruthy();
  const freshDeck = async (): Promise<Json> =>
    readJson(await request.get(`${API}/presentations/${deckId}`, { headers: owner }));

  // Step 4: narrative outline grounded in the requirement.
  const outline = await readJson(
    await request.post(`${API}/presentations/${deckId}/narrative-outline`, {
      headers: owner,
      data: {
        goal: "SaaS CRM launch pitch for executive buyers",
        slideCount: 4,
        requirementIds: [requirement.id],
      },
    }),
  );
  const sections = outline.sections as Array<Json>;
  expect(sections.length).toBeGreaterThanOrEqual(1);

  // Step 5: generate slides for both outline sections.
  const gen1 = await readJson(
    await request.post(`${API}/presentations/${deckId}/generate-slides`, {
      headers: owner,
      data: { outline, sectionId: "section-1", generationKey: `golden-${stamp}-1` },
    }),
  );
  const gen2 = await readJson(
    await request.post(`${API}/presentations/${deckId}/generate-slides`, {
      headers: owner,
      data: { outline, sectionId: "section-2", generationKey: `golden-${stamp}-2` },
    }),
  );
  const generated = [
    ...((gen1.slides as Json[] | undefined) ?? []),
    ...((gen2.slides as Json[] | undefined) ?? []),
  ];
  const createdSlides = generated.filter((s) => s.status === "created");
  expect(createdSlides.length).toBeGreaterThanOrEqual(2);
  const slideIds = createdSlides.map((s) => s.slideId as string);
  const firstSlide = await readJson(
    await request.get(`${API}/slides/${slideIds[0] as string}`, { headers: owner }),
  );
  expect(((firstSlide.elements as Json[]) ?? []).length).toBeGreaterThanOrEqual(1);

  // Step 6: attach the requirement as stamped evidence.
  const refsUrl = `${API}/presentations/${deckId}/slides/${slideIds[0] as string}/references`;
  const attached = await readJson(
    await request.post(refsUrl, {
      headers: owner,
      data: { entityId: requirement.id, expectedVersion: firstSlide.version },
    }),
  );
  const attachedRefs = attached.references as Array<Json>;
  expect(attachedRefs.length).toBe(1);
  expect(attachedRefs[0]?.capturedVersion).toBe(requirement.version);

  // Step 7: theme + layout.
  await readJson(
    await request.patch(`${API}/presentations/${deckId}`, {
      headers: owner,
      data: { themeId: "DARK", expectedVersion: (await freshDeck()).version },
    }),
  );
  const slideNow = await readJson(
    await request.get(`${API}/slides/${slideIds[0] as string}`, { headers: owner }),
  );
  await readJson(
    await request.patch(`${API}/slides/${slideIds[0] as string}`, {
      headers: owner,
      data: { layoutId: "TITLE_CONTENT", expectedVersion: slideNow.version },
    }),
  );

  // Step 8: speaker notes pack.
  await readJson(
    await request.post(`${API}/presentations/${deckId}/speaker-notes`, {
      headers: owner,
      data: {},
    }),
  );
  const noted = await readJson(
    await request.get(`${API}/slides/${slideIds[0] as string}`, { headers: owner }),
  );
  expect(((noted.speakerNotes as string) ?? "").trim().length).toBeGreaterThan(0);

  // Step 9: quality report computes.
  const quality = await readJson(
    await request.get(`${API}/presentations/${deckId}/quality`, { headers: owner }),
  );
  expect(Array.isArray(quality.findings)).toBe(true);

  // Step 10: source moves → stale → propose → apply refresh.
  await readJson(
    await request.patch(`${API}/requirements/${requirement.id as string}`, {
      headers: owner,
      data: { title: "One-click CRM onboarding v2", expectedVersion: requirement.version },
    }),
  );
  const stale = await readJson(
    await request.get(`${API}/presentations/${deckId}/stale`, { headers: owner }),
  );
  expect(stale.staleSlideCount).toBeGreaterThanOrEqual(1);
  const proposalsRes = await readJson(
    await request.post(`${API}/presentations/${deckId}/refresh-proposals`, {
      headers: owner,
      data: {},
    }),
  );
  const proposals = proposalsRes.proposals as Array<Json>;
  expect(proposals.length).toBeGreaterThanOrEqual(1);
  const accepted = proposals.map((p) => ({
    slideId: p.slideId,
    elements: p.after,
    before: p.before,
  }));
  await readJson(
    await request.post(`${API}/presentations/${deckId}/apply-refresh`, {
      headers: owner,
      data: { accepted },
    }),
  );
  const staleAfter = await readJson(
    await request.get(`${API}/presentations/${deckId}/stale`, { headers: owner }),
  );
  expect(staleAfter.staleSlideCount).toBe(0);

  // Step 11: review comment + resolve, then publish lifecycle.
  const comment = await readJson(
    await request.post(`${API}/presentations/${deckId}/comments`, {
      headers: owner,
      data: {
        body: "Golden review: pricing slide needs the annual discount.",
        slideId: slideIds[0],
      },
    }),
  );
  await readJson(
    await request.post(`${API}/presentations/${deckId}/comments/${comment.id as string}/resolve`, {
      headers: owner,
      data: { resolved: true },
    }),
  );
  for (const action of ["submit", "approve", "publish"]) {
    await readJson(
      await request.post(`${API}/presentations/${deckId}/transition`, {
        headers: owner,
        data: { action, expectedVersion: (await freshDeck()).version },
      }),
    );
  }
  expect((await freshDeck()).status).toBe("PUBLISHED");

  // Step 12: export fidelity — PPTX parts + PDF page count.
  const exportAndWait = async (format: string): Promise<Json> => {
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
    return created;
  };
  const deckSlideCount = ((await freshDeck()).slideIds as string[]).length;
  const pptxJob = await exportAndWait("PPTX");
  const pptxRes = await request.get(
    `${API}/presentations/${deckId}/exports/${pptxJob.id as string}/download`,
    { headers: owner },
  );
  expect(pptxRes.ok()).toBeTruthy();
  const pptxBytes = Buffer.from(await pptxRes.body());
  expect(pptxBytes.length).toBeGreaterThan(2000);
  const tmp = mkdtempSync(join(tmpdir(), "golden-pptx-"));
  const zipPath = join(tmp, "deck.zip");
  writeFileSync(zipPath, pptxBytes);
  const outDir = join(tmp, "out");
  execSync(
    `powershell -NoProfile -Command "Expand-Archive -Force -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${outDir.replace(/'/g, "''")}'"`,
    { stdio: "pipe" },
  );
  const slidesDir = join(outDir, "ppt", "slides");
  expect(existsSync(slidesDir)).toBe(true);
  const slideParts = readdirSync(slidesDir).filter((f) => /^slide\d+\.xml$/.test(f));
  expect(slideParts.length).toBe(deckSlideCount);
  const slide1Xml = readFileSync(join(slidesDir, "slide1.xml"), "utf8");
  expect(slide1Xml).toContain("<a:t>");
  expect(existsSync(join(outDir, "ppt", "notesSlides", "notesSlide1.xml"))).toBe(true);

  const pdfJob = await exportAndWait("PDF");
  const pdfRes = await request.get(
    `${API}/presentations/${deckId}/exports/${pdfJob.id as string}/download`,
    { headers: owner },
  );
  const pdfText = (await pdfRes.body()).toString("utf8");
  expect(pdfText.startsWith("%PDF")).toBe(true);
  expect(pdfText).toContain(`/Count ${deckSlideCount}`);

  // Step 13: share link — public bundle without notes.
  const share = await readJson(
    await request.post(`${API}/presentations/${deckId}/shares`, { headers: owner, data: {} }),
  );
  const bundleRes = await anon.get(`${API}/shared-presentations/${share.token as string}`);
  expect(bundleRes.ok()).toBeTruthy();
  const bundleText = await bundleRes.text();
  const bundle = JSON.parse(bundleText) as { deck: { title: string }; slides: unknown[] };
  expect(bundle.deck.title).toContain("Acme CRM Launch PRD");
  expect(bundle.slides).toHaveLength(deckSlideCount);
  expect(bundleText).not.toContain("speakerNotes");

  // ── Dataset metrics ─────────────────────────────────────────
  const datasetDeckRes = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers: owner,
      data: { title: "Dataset Deck" },
    }),
  );
  const datasetDeckId = datasetDeckRes.id as string;
  let datasetVersion = datasetDeckRes.version as number;
  const requirements: Json[] = [];
  for (let i = 0; i < 3; i++) {
    requirements.push(
      await readJson(
        await request.post(`${API}/projects/${projectId}/requirements`, {
          headers: owner,
          data: { title: `Dataset requirement ${i}`, description: `Seeded metric entity ${i}.` },
        }),
      ),
    );
  }
  const datasetSlideIds: string[] = [];
  for (let i = 0; i < 10; i++) {
    const slide = await readJson(
      await request.post(`${API}/presentations/${datasetDeckId}/slides`, {
        headers: owner,
        data: {
          expectedVersion: datasetVersion,
          elements: [
            {
              id: `dt-${i}`,
              kind: "TEXT",
              text: `Dataset slide ${i}`,
              x: 60,
              y: 60,
              width: 700,
              height: 80,
            },
            { id: `ds-${i}`, kind: "SHAPE", shape: "RECT", x: 60, y: 200, width: 240, height: 140 },
          ],
        },
      }),
    );
    datasetVersion += 1;
    datasetSlideIds.push(slide.id as string);
  }
  // Schema validity: every slide reads back with known element kinds.
  const ALLOWED_KINDS = new Set([
    "TEXT",
    "SHAPE",
    "IMAGE",
    "ICON",
    "CHART",
    "TABLE",
    "DIAGRAM",
    "ROADMAP",
    "METRIC",
    "PRODUCT_REFERENCE",
  ]);
  let validSlides = 0;
  for (const id of datasetSlideIds) {
    const slide = await readJson(await request.get(`${API}/slides/${id}`, { headers: owner }));
    const elements = slide.elements as Array<{ kind: string }>;
    if (elements.every((e) => ALLOWED_KINDS.has(e.kind))) validSlides += 1;
  }
  expect(validSlides / datasetSlideIds.length).toBe(1);

  // Attach one rotating requirement per slide; all captures current.
  let validRefs = 0;
  for (let i = 0; i < datasetSlideIds.length; i++) {
    const slideId = datasetSlideIds[i] as string;
    const req = requirements[i % 3] as Json;
    const slide = await readJson(await request.get(`${API}/slides/${slideId}`, { headers: owner }));
    await readJson(
      await request.post(`${API}/presentations/${datasetDeckId}/slides/${slideId}/references`, {
        headers: owner,
        data: { entityId: req.id, expectedVersion: slide.version },
      }),
    );
    const refs = await readJson(
      await request.get(`${API}/presentations/${datasetDeckId}/slides/${slideId}/references`, {
        headers: owner,
      }),
    );
    const list = refs.references as Array<Json>;
    if (list.length === 1 && list[0]?.capturedVersion === req.version) validRefs += 1;
  }
  expect(validRefs / datasetSlideIds.length).toBe(1);

  // Bump every requirement → stale detection must flag all 10 slides.
  for (const req of requirements) {
    await readJson(
      await request.patch(`${API}/requirements/${req.id as string}`, {
        headers: owner,
        data: { title: `${req.title as string} revised`, expectedVersion: req.version },
      }),
    );
  }
  const datasetStale = await readJson(
    await request.get(`${API}/presentations/${datasetDeckId}/stale`, { headers: owner }),
  );
  const flagged = new Set(
    (datasetStale.staleSlides as Array<{ slideId: string }>).map((s) => s.slideId),
  );
  const detected = datasetSlideIds.filter((id) => flagged.has(id)).length;
  expect(detected / datasetSlideIds.length).toBe(1);

  // Unauthorized reads of the dataset deck: zero successes.
  let unauthorized = 0;
  for (const id of [datasetDeckId, ...datasetSlideIds.slice(0, 3)]) {
    const url = id === datasetDeckId ? `${API}/presentations/${id}` : `${API}/slides/${id}`;
    const res = await request.get(url, { headers: outsider });
    if (res.ok()) unauthorized += 1;
  }
  expect(unauthorized).toBe(0);
});

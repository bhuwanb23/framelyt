import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.16: quality intelligence — a seeded-defect deck
 * (overflow, overlap, duplicate, unsupported claim, low contrast)
 * produces addressed findings from the deterministic engine, the
 * AI critique merges advisory findings, and the studio panel
 * groups them by severity.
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

interface Finding {
  code: string;
  severity: string;
  slideId: string | null;
}

test("quality: seeded defects detected, AI critique merges, panel groups", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-quality-${stamp}@example.com`;
  const wsName = `PresQuality WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Quality User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Quality Project");
  await page.getByRole("button", { name: "Create project", exact: true }).click({
    timeout: 20_000,
  });
  await expect(page.getByText("Quality Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Defect deck" },
    }),
  );
  const deckId = deck.id as string;

  const text = (id: string, body: string, x = 64, y = 64, extra: Json = {}): Json => ({
    id,
    kind: "TEXT",
    text: body,
    x,
    y,
    width: 600,
    height: 80,
    ...extra,
  });

  // Slide 1: title + claim without refs + ghost text + OOB + overlap pair.
  const slide1 = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: {
        expectedVersion: deck.version,
        elements: [
          text("title-1", "Quarterly booking review", 64, 48, { fontSize: 48 }),
          text("claim-1", "Bookings increased 18% this quarter across all clinics."),
          text("ghost-1", "barely visible footnote text here", 64, 600, { color: "#ffffff" }),
          text("oob-1", "clipped at the edge", 1200, 48, { width: 400 }),
          text("ov-a", "first overlapping block of text", 64, 300, { width: 500, height: 140 }),
          text("ov-b", "second overlapping block of text", 64, 340, { width: 500, height: 140 }),
        ],
      },
    }),
  );
  const deckNow = await readJson(await request.get(`${API}/presentations/${deckId}`, { headers }));
  // Slide 2: a plain claim slide; slide 3 is its exact duplicate.
  const dupElements = [
    text("title-1", "Quarterly booking review", 64, 48, { fontSize: 48 }),
    text("claim-1", "Bookings increased 18% this quarter across all clinics."),
    text("ghost-1", "barely visible footnote text here", 64, 600, { color: "#ffffff" }),
  ];
  await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: { expectedVersion: deckNow.version, elements: dupElements },
    }),
  );
  const deckNow2 = await readJson(await request.get(`${API}/presentations/${deckId}`, { headers }));
  await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: { expectedVersion: deckNow2.version, elements: dupElements },
    }),
  );

  const report = await readJson(
    await request.get(`${API}/presentations/${deckId}/quality`, { headers }),
  );
  const findings = report.findings as Finding[];
  const codes = findings.map((f) => f.code);
  expect(codes).toContain("OUT_OF_BOUNDS");
  expect(codes).toContain("OVERLAP");
  expect(codes).toContain("LOW_CONTRAST");
  expect(codes).toContain("UNSUPPORTED_CLAIM");
  expect(codes).toContain("DUPLICATE_SLIDE");
  const oob = findings.find((f) => f.code === "OUT_OF_BOUNDS");
  expect(oob?.slideId).toBe(slide1.id);
  expect((report.summary as Json).slidesChecked).toBe(3);

  // AI critique merges advisory findings on top.
  const reviewed = await readJson(
    await request.post(`${API}/presentations/${deckId}/quality-review`, {
      headers,
      data: { audience: "Executives" },
    }),
  );
  const reviewedFindings = reviewed.findings as Finding[];
  expect(reviewedFindings.some((f) => f.code === "AI_CRITIQUE")).toBeTruthy();
  expect(reviewedFindings.some((f) => f.code === "OUT_OF_BOUNDS")).toBeTruthy();

  // Studio panel: run check, grouped severity summary visible.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const panel = page.getByLabel("Presentation quality");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await panel.getByRole("button", { name: "Run quality check", exact: true }).click();
  await expect(panel.getByLabel("Quality summary")).toBeVisible({ timeout: 30_000 });
  await expect(panel).toContainText("OUT_OF_BOUNDS");
  await expect(panel).toContainText("UNSUPPORTED_CLAIM");
});

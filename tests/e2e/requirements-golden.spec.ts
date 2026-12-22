import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave H (3.8.22) — golden-dataset evaluation (blueprint §27).
 * Programmatically seeded fixtures at blueprint counts for the measured
 * pools (20 ambiguous, 15 duplicate pairs, 15 contradictory pairs) with
 * smaller functional/NFR/user-story pools (30/10/10, recorded honestly):
 *   - ambiguity recall (deterministic vague-term findings) >= 90%
 *   - duplicate recall (deterministic title preset) >= 90%
 *   - conflict recall (obligation-vs-negation preset) >= 85%
 *   - false positives: clean pool yields zero ambiguity findings and zero
 *     clean-clean dedupe pairs
 *   - direct-dependency impact recall 100% on a seeded chain
 *   - stable unique REQ keys on 100% of seeded requirements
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

type Req = { id: string; key: string; title: string };

const VAGUE = [
  "very fast",
  "user-friendly",
  "intuitive",
  "robust",
  "seamless",
  "flexible",
  "appropriate",
  "reasonable",
  "scalable",
  "quickly",
];
const CLEAN_TOPICS = [
  "invoice",
  "shipment",
  "payroll",
  "archive",
  "ledger",
  "catalog",
  "permit",
  "dispatch",
  "inventory",
  "certificate",
  "voucher",
  "manifest",
  "roster",
  "customs",
  "timetable",
  "warehouse",
  "harvest",
  "quota",
  "licence",
  "docket",
  "consignment",
  "auction",
  "registry",
  "bulletin",
  "calendar",
  "directory",
  "escrow",
  "freight",
  "gazette",
  "harbour",
];

test("requirements golden dataset: ambiguity/duplicate/conflict recall + false positives", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `req-golden-${stamp}@example.com`;
  const wsName = `ReqGolden WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Golden User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Golden Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Golden Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  // ---- Seed pools (bulk, 30/call).
  const cleanItems = CLEAN_TOPICS.map((topic, i) => ({
    title: `Handle ${topic} records ${i + 1}`,
    description: `The system shall export ${topic} records for the operations team at month end.`,
    reqType: "FUNCTIONAL",
  }));
  const ambiguousItems = Array.from({ length: 20 }, (_, i) => ({
    title: `Ambiguous service ${i + 1} quality`,
    description: `The ${CLEAN_TOPICS[i % CLEAN_TOPICS.length]} service shall be ${VAGUE[i % VAGUE.length]} for clinic staff.`,
    reqType: "NONFUNCTIONAL",
  }));
  // Bulk create dedupes identical titles, so the A-side goes in bulk and the
  // identical-title twins are created individually after seeding.
  const dupPairsItems: Array<{ title: string; description: string; reqType: string }> = [];
  const dupTwinItems: Array<{ title: string; description: string; reqType: string }> = [];
  for (let k = 1; k <= 15; k++) {
    dupPairsItems.push({
      title: `Reminder channel ${k}`,
      description: `The system shall send a reminder through channel ${k} one day before the deadline.`,
      reqType: "FUNCTIONAL",
    });
    dupTwinItems.push({
      title: `Reminder channel ${k}`,
      description: `The system shall email a reminder via channel ${k} the day before each deadline.`,
      reqType: "FUNCTIONAL",
    });
  }
  const conflictPairsItems: Array<{ title: string; description: string; reqType: string }> = [];
  for (let k = 1; k <= 15; k++) {
    const topic = CLEAN_TOPICS[(k * 2) % CLEAN_TOPICS.length];
    conflictPairsItems.push({
      title: `Policy ${k} allowance`,
      description: `The system shall allow ${topic} access for clinic staff during onboarding.`,
      reqType: "FUNCTIONAL",
    });
    conflictPairsItems.push({
      title: `Policy ${k} prohibition`,
      description: `The system shall never allow ${topic} access for clinic staff during onboarding.`,
      reqType: "FUNCTIONAL",
    });
  }
  const userStoryItems = Array.from({ length: 10 }, (_, i) => ({
    title: `Story ${i + 1} outcome`,
    description: `As a clinician I can review ${CLEAN_TOPICS[(i + 7) % CLEAN_TOPICS.length]} outcomes for my ward.`,
    reqType: "USER",
  }));
  const nfrItems = Array.from({ length: 10 }, (_, i) => ({
    title: `NFR ${i + 1} constraint`,
    description: `The system shall retain ${CLEAN_TOPICS[(i + 11) % CLEAN_TOPICS.length]} audit logs for seven years.`,
    reqType: "NONFUNCTIONAL",
  }));

  const allItems = [
    ...cleanItems,
    ...ambiguousItems,
    ...dupPairsItems,
    ...conflictPairsItems,
    ...userStoryItems,
    ...nfrItems,
  ];
  const created: Req[] = [];
  for (let start = 0; start < allItems.length; start += 30) {
    const chunk = allItems.slice(start, start + 30);
    const r = await request.post(`${API}/projects/${projectId}/requirements/bulk`, {
      headers,
      data: { requirements: chunk },
    });
    expect(r.status(), `bulk@${start}`).toBe(201);
    created.push(...((await r.json()) as { created: Req[] }).created);
  }
  // Identical-title duplicate twins (bulk dedupes by title; single create does not).
  for (const twin of dupTwinItems) {
    const r = await request.post(`${API}/projects/${projectId}/requirements`, {
      headers,
      data: twin,
    });
    expect(r.status(), `twin create ${twin.title}`).toBe(201);
    created.push((await r.json()) as Req);
  }
  expect(created.length).toBe(allItems.length + dupTwinItems.length);
  const byTitle = new Map<string, Req[]>();
  for (const req of created) {
    byTitle.set(req.title, [...(byTitle.get(req.title) ?? []), req]);
  }

  // Stable identifiers: 100% unique REQ keys.
  const keys = created.map((r) => r.key);
  expect(new Set(keys).size).toBe(keys.length);
  expect(keys.every((k) => /^REQ-\d+$/.test(k))).toBe(true);

  const cleanIds = new Set(
    CLEAN_TOPICS.map((t, i) => byTitle.get(`Handle ${t} records ${i + 1}`)![0]!.id),
  );

  // ---- Ambiguity recall >= 90% (18/20) + clean false positives = 0.
  const ambiguousReqs = Array.from(
    { length: 20 },
    (_, i) => byTitle.get(`Ambiguous service ${i + 1} quality`)![0]!,
  );
  let ambiguityHits = 0;
  for (const req of ambiguousReqs) {
    const r = await request.post(`${API}/requirements/${req.id}/quality-analysis`, {
      headers,
      data: {},
    });
    expect(r.status()).toBe(201);
    const body = (await r.json()) as { findings: Array<{ dimension: string }> };
    if (body.findings.some((f) => f.dimension === "AMBIGUITY")) ambiguityHits++;
  }
  console.log(`ambiguity recall: ${ambiguityHits}/20`);
  expect(ambiguityHits).toBeGreaterThanOrEqual(18);

  let cleanAmbiguityHits = 0;
  for (const id of [...cleanIds].slice(0, 10)) {
    const r = await request.post(`${API}/requirements/${id}/quality-analysis`, {
      headers,
      data: {},
    });
    const body = (await r.json()) as { findings: Array<{ dimension: string }> };
    if (body.findings.some((f) => f.dimension === "AMBIGUITY")) cleanAmbiguityHits++;
  }
  expect(cleanAmbiguityHits).toBe(0);

  // ---- Duplicate + conflict recall via one scan.
  const scanRes = await request.post(`${API}/projects/${projectId}/requirements/dedupe-scan`, {
    headers,
    data: {},
  });
  expect(scanRes.status()).toBe(201);
  const scan = (await scanRes.json()) as {
    pairs: Array<{ aId: string; bId: string; kind: string }>;
  };
  const kindOf = (x: string, y: string) =>
    scan.pairs.find((p) => (p.aId === x && p.bId === y) || (p.aId === y && p.bId === x))?.kind;

  let dupHits = 0;
  for (let k = 1; k <= 15; k++) {
    const [first, second] = byTitle.get(`Reminder channel ${k}`)!;
    if (kindOf(first!.id, second!.id) === "DUPLICATE") dupHits++;
  }
  console.log(`duplicate recall: ${dupHits}/15`);
  expect(dupHits).toBeGreaterThanOrEqual(14); // >=90% (14/15 = 93%)

  let conflictHits = 0;
  for (let k = 1; k <= 15; k++) {
    const allow = byTitle.get(`Policy ${k} allowance`)![0]!;
    const deny = byTitle.get(`Policy ${k} prohibition`)![0]!;
    if (kindOf(allow.id, deny.id) === "CONFLICT") conflictHits++;
  }
  console.log(`conflict recall: ${conflictHits}/15`);
  expect(conflictHits).toBeGreaterThanOrEqual(13); // >=85% (13/15 = 87%)

  // False positives: zero clean-clean pairs classified as actionable
  // duplicates/conflicts. RELATED candidacy is the scan's working set for
  // human review, not a false positive (blueprint §27 FP semantics).
  const cleanCleanFlagged = scan.pairs.filter(
    (p) =>
      cleanIds.has(p.aId) &&
      cleanIds.has(p.bId) &&
      (p.kind === "DUPLICATE" || p.kind === "CONFLICT"),
  );
  expect(cleanCleanFlagged.length).toBe(0);

  // ---- Direct-dependency impact recall 100% on a seeded chain.
  const chain = [...cleanIds].slice(0, 5);
  for (let i = 0; i < chain.length - 1; i++) {
    const r = await request.post(`${API}/requirements/${chain[i]}/dependencies`, {
      headers,
      data: { targetId: chain[i + 1], type: "DEPENDS_ON" },
    });
    expect(r.status()).toBe(201);
  }
  for (let i = 1; i < chain.length; i++) {
    const r = await request.post(`${API}/requirements/${chain[i]}/impact-preview`, {
      headers,
      data: { patch: { title: `Renamed ${i}` } },
    });
    expect(r.status()).toBe(201);
    const body = (await r.json()) as { affected: Array<{ entityId: string | null }> };
    expect(body.affected.some((a) => a.entityId === chain[i - 1])).toBe(true);
  }

  // ---- Evidence linkage integrity (citation validity proxy: 5/5 links round-trip).
  const evTargets = [...cleanIds].slice(0, 5);
  for (const id of evTargets) {
    const r = await request.post(`${API}/requirements/${id}/evidence`, {
      headers,
      data: {
        sourceLocation: "Golden fixture source",
        excerpt: "Seeded evidence excerpt for linkage checks.",
        verificationStatus: "SUPPORTED",
      },
    });
    expect(r.status()).toBe(201);
  }
  for (const id of evTargets) {
    const r = await request.get(`${API}/requirements/${id}/evidence`, { headers });
    const rows = (await r.json()) as Array<{ sourceLocation: string }>;
    expect(rows.some((row) => row.sourceLocation === "Golden fixture source")).toBe(true);
  }
});

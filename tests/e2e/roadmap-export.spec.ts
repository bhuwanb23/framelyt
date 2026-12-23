import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9.19 (Wave M) — sharing & export: JSON/CSV/SVG server-side
 * exports with audience presets (executive milestones/releases only,
 * engineering full graph, release scope) over canonical or baseline
 * source (baseline export freezes pre-mutation titles), plus hashed
 * share links (public read-only view, revoke + expiry → uniform 404)
 * and the export panel download UI. PDF/PNG stay deferred to
 * Document/Canvas studios per the locked 3.9.19 decision.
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

interface ExportDoc {
  audience: string;
  source: { type: string; baselineName: string | null };
  summary: { itemCount: number; milestoneCount: number; releaseCount: number };
  items: Array<{ title: string; itemType: string; dependsOnTitles: string[] }>;
}

test("roadmap export: audience presets, baseline fidelity, CSV/SVG rendering, share lifecycle, panel download", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-m-${stamp}@example.com`;
  const wsName = `RmM WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap M User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  const submit = page.getByRole("button", { name: "Create account", exact: true });
  await expect(submit).toBeVisible({ timeout: 15_000 });
  await submit.click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Export Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Export Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers,
    data: { title: "Export Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  async function makeItem(title: string, data: Record<string, unknown>) {
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers,
      data: { roadmapId, title, ...data },
    });
    expect(res.status(), title).toBe(201);
    return (await res.json()) as { id: string; version: number };
  }

  const milestone = await makeItem("MVP Launch", {
    itemType: "MILESTONE",
    targetDate: "2026-02-02T00:00:00.000Z",
  });
  const release = await makeItem("R1", { itemType: "RELEASE" });
  const checkout = await makeItem("Checkout", {
    itemType: "FEATURE",
    parentId: milestone.id,
    estimateValue: 3,
    estimateUnit: "PERSON_DAYS",
    startDate: "2026-01-05T00:00:00.000Z",
    endDate: "2026-01-09T00:00:00.000Z",
  });
  const payments = await makeItem("Payments", {
    itemType: "FEATURE",
    parentId: release.id,
    estimateValue: 2,
    estimateUnit: "PERSON_DAYS",
    startDate: "2026-01-12T00:00:00.000Z",
    endDate: "2026-01-14T00:00:00.000Z",
  });
  const depRes = await request.post(`${API}/roadmap-items/${payments.id}/dependencies`, {
    headers,
    data: { targetId: checkout.id, direction: "DEPENDS_ON" },
  });
  expect(depRes.status()).toBe(201);

  // Walk lifecycle to ACTIVE and capture a baseline before mutation.
  async function freshVersion(): Promise<number> {
    const list = (await (
      await request.get(`${API}/projects/${projectId}/roadmaps`, { headers })
    ).json()) as Array<{ id: string; version: number }>;
    return list.find((r) => r.id === roadmapId)!.version;
  }
  for (const action of ["IN_REVIEW", "APPROVED", "ACTIVE"] as const) {
    const res = await request.post(`${API}/roadmaps/${roadmapId}/lifecycle`, {
      headers,
      data: { action, expectedVersion: await freshVersion() },
    });
    expect(res.status(), `transition ${action}`).toBe(201);
  }
  const baselineRes = await request.post(`${API}/roadmaps/${roadmapId}/baselines`, {
    headers,
    data: { name: "Export Baseline v1" },
  });
  expect(baselineRes.status()).toBe(201);
  const baselineId = ((await baselineRes.json()) as { id: string }).id;

  // Mutate canonical after baseline capture.
  const rename = await request.patch(`${API}/roadmap-items/${checkout.id}`, {
    headers,
    data: { title: "Checkout renamed", expectedVersion: checkout.version },
  });
  expect(rename.status()).toBe(200);

  const exportUrl = (qs: string) => `${API}/roadmaps/${roadmapId}/export?${qs}`;

  // Executive JSON: milestone + release only; canonical source.
  const execRes = await request.get(exportUrl("format=JSON&audience=EXECUTIVE"), { headers });
  expect(execRes.status()).toBe(200);
  const execDoc = (await execRes.json()) as ExportDoc;
  expect(execDoc.source.type).toBe("canonical");
  expect(execDoc.summary.milestoneCount).toBe(1);
  expect(execDoc.summary.releaseCount).toBe(1);
  expect(execDoc.items.map((i) => i.title)).toEqual(expect.arrayContaining(["MVP Launch", "R1"]));
  expect(execDoc.items.map((i) => i.title)).not.toContain("Checkout renamed");

  // Engineering JSON: renamed title + resolved dependency titles.
  const engRes = await request.get(exportUrl("format=JSON&audience=ENGINEERING"), { headers });
  const engDoc = (await engRes.json()) as ExportDoc;
  expect(engDoc.items.map((i) => i.title)).toContain("Checkout renamed");
  const paymentsItem = engDoc.items.find((i) => i.title === "Payments");
  expect(paymentsItem?.dependsOnTitles).toEqual(["Checkout renamed"]);

  // CSV: header + rows, text/csv content type.
  const csvRes = await request.get(exportUrl("format=CSV&audience=ENGINEERING"), { headers });
  expect(csvRes.status()).toBe(200);
  expect(csvRes.headers()["content-type"]).toContain("text/csv");
  const csv = await csvRes.text();
  expect(csv.split("\n")[0]).toContain("dependsOn");
  expect(csv).toContain("Checkout renamed");

  // SVG: deterministic timeline with assumptions footer.
  const svgRes = await request.get(exportUrl("format=SVG&audience=ENGINEERING"), { headers });
  expect(svgRes.status()).toBe(200);
  const svg = await svgRes.text();
  expect(svg.trimStart().startsWith("<?xml")).toBe(true);
  expect(svg).toContain("Checkout renamed");
  expect(svg).toContain("Source: canonical");

  // Baseline JSON freezes the pre-mutation title.
  const baseRes = await request.get(
    exportUrl(`format=JSON&audience=ENGINEERING&baselineId=${baselineId}`),
    { headers },
  );
  expect(baseRes.status()).toBe(200);
  const baseDoc = (await baseRes.json()) as ExportDoc;
  expect(baseDoc.source.type).toBe("baseline");
  expect(baseDoc.source.baselineName).toBe("Export Baseline v1");
  expect(baseDoc.items.map((i) => i.title)).toContain("Checkout");
  expect(baseDoc.items.map((i) => i.title)).not.toContain("Checkout renamed");

  // Anonymous export is rejected (no auth guard exception here).
  expect((await request.get(exportUrl("format=JSON"))).status()).toBe(401);

  // Share lifecycle: create -> public 200 -> revoke -> 404; expiry 0 -> 404.
  const shareRes = await request.post(`${API}/roadmaps/${roadmapId}/shares`, {
    headers,
    data: {},
  });
  expect(shareRes.status()).toBe(201);
  const share = (await shareRes.json()) as { id: string; token: string };
  expect(share.token.length).toBeGreaterThanOrEqual(32);

  const pubRes = await request.get(`${API}/public/roadmaps/${share.token}`);
  expect(pubRes.status()).toBe(200);
  const pub = (await pubRes.json()) as {
    roadmap: { title: string };
    milestones: Array<{ title: string }>;
  };
  expect(pub.roadmap.title).toBe("Export Roadmap");
  expect(pub.milestones.map((m) => m.title)).toContain("MVP Launch");

  const revokeRes = await request.post(`${API}/roadmaps/${roadmapId}/shares/${share.id}/revoke`, {
    headers,
    data: {},
  });
  expect(revokeRes.status()).toBe(201);
  expect((await request.get(`${API}/public/roadmaps/${share.token}`)).status()).toBe(404);

  const expiredRes = await request.post(`${API}/roadmaps/${roadmapId}/shares`, {
    headers,
    data: { expiresInDays: 0 },
  });
  expect(expiredRes.status()).toBe(201);
  const expiredToken = ((await expiredRes.json()) as { token: string }).token;
  expect((await request.get(`${API}/public/roadmaps/${expiredToken}`)).status()).toBe(404);
  expect((await request.get(`${API}/public/roadmaps/not-a-real-token`)).status()).toBe(404);

  // Share list never leaks tokens.
  const listRes = await request.get(`${API}/roadmaps/${roadmapId}/shares`, { headers });
  const shares = (await listRes.json()) as Array<Record<string, unknown>>;
  expect(shares.length).toBeGreaterThanOrEqual(2);
  expect(shares.every((s) => !("token" in s) && !("tokenHash" in s))).toBe(true);

  // UI: panel downloads an SVG file.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 15_000 });
  await explorer
    .getByRole("button", { name: "Export Roadmap", exact: true })
    .click({ timeout: 20_000 });

  const panel = page.getByLabel("Roadmap export and sharing", { exact: true });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await panel.getByLabel(/export format/i).selectOption("SVG", { timeout: 10_000 });
  await expect(panel).toContainText("Export Baseline v1", { timeout: 15_000 });
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 20_000 }),
    panel.getByRole("button", { name: /download export/i }).click({ timeout: 20_000 }),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.svg$/);
});

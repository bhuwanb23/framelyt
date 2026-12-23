import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9.17 (Wave K) — living roadmaps: a requirement change
 * produces an impact report (linked items, affected milestones,
 * stale links, schedule delta, deterministic suggestions) via both
 * GET /requirements/:id/roadmap-impact and POST impact-preview,
 * without silently modifying the canonical roadmap. The stale-link
 * signal also feeds 3.9.14 risk detection.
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

interface ImpactReport {
  requirements: Array<{ id: string; lifecycleStatus: string | null }>;
  roadmaps: Array<{
    roadmapId: string;
    affectedItems: Array<{ itemId: string; title: string }>;
    affectedMilestones: Array<{ title: string; reason: string }>;
    staleLinks: Array<{ itemId: string; requirementId: string }>;
    finishDate: string | null;
    finishWithoutLinkedItems: string | null;
    finishShiftWorkingDays: number | null;
  }>;
  suggestions: Array<{ type: string; itemId: string | null; requirementId: string | null }>;
}

test("roadmap impact: SUPERSEDED report names item+milestone, stale flags, schedule delta, canonical untouched, panel UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-k-${stamp}@example.com`;
  const wsName = `RmK WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap K User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Living Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Living Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers,
    data: { title: "Living Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  async function makeItem(title: string, data: Record<string, unknown>): Promise<string> {
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers,
      data: { roadmapId, title, ...data },
    });
    expect(res.status(), title).toBe(201);
    return ((await res.json()) as { id: string }).id;
  }

  const milestoneId = await makeItem("MVP Launch", {
    itemType: "MILESTONE",
    targetDate: "2026-02-02T00:00:00.000Z",
  });
  const checkoutId = await makeItem("Checkout", {
    itemType: "FEATURE",
    parentId: milestoneId,
    estimateValue: 3,
    estimateUnit: "PERSON_DAYS",
    startDate: "2026-01-05T00:00:00.000Z",
  });
  const paymentsId = await makeItem("Payments", {
    itemType: "FEATURE",
    estimateValue: 2,
    estimateUnit: "PERSON_DAYS",
  });
  const depRes = await request.post(`${API}/roadmap-items/${paymentsId}/dependencies`, {
    headers,
    data: { targetId: checkoutId, direction: "DEPENDS_ON" },
  });
  expect(depRes.status(), "Payments depends on Checkout").toBe(201);

  // Approved requirement, then linked from Checkout.
  const reqRes = await request.post(`${API}/projects/${projectId}/requirements`, {
    headers,
    data: {
      title: "Checkout must support cards",
      description: "Customers shall pay by card at checkout.",
      criteriaException: true,
    },
  });
  expect(reqRes.status()).toBe(201);
  const reqId = ((await reqRes.json()) as { id: string }).id;
  for (const [lifecycle, expectedVersion] of [
    ["SUBMITTED", 1],
    ["IN_REVIEW", 2],
    ["APPROVED", 3],
  ] as const) {
    const patchRes = await request.patch(`${API}/requirements/${reqId}`, {
      headers,
      data: { lifecycle, expectedVersion },
    });
    expect(patchRes.status(), `walk to ${lifecycle}`).toBe(200);
  }
  const linkRes = await request.post(`${API}/roadmap-items/${checkoutId}/links`, {
    headers,
    data: { targetId: reqId, linkType: "IMPLEMENTS" },
  });
  expect(linkRes.status()).toBe(201);

  // Phase 1: approved requirement -> clean report, exact schedule delta.
  const report1Res = await request.get(`${API}/requirements/${reqId}/roadmap-impact`, { headers });
  expect(report1Res.status()).toBe(200);
  const report1 = (await report1Res.json()) as ImpactReport;
  expect(report1.requirements[0]?.lifecycleStatus).toBe("APPROVED");
  const rm1 = report1.roadmaps[0];
  expect(rm1, "roadmap section").toBeTruthy();
  expect(rm1!.affectedItems.map((i) => i.itemId)).toContain(checkoutId);
  expect(rm1!.affectedMilestones).toEqual([
    { itemId: milestoneId, title: "MVP Launch", reason: "ancestor" },
  ]);
  expect(rm1!.staleLinks).toEqual([]);
  expect(rm1!.finishDate).toBe("2026-01-09");
  expect(rm1!.finishWithoutLinkedItems).toBe("2026-01-06");
  expect(rm1!.finishShiftWorkingDays).toBe(3);
  expect(report1.suggestions.filter((s) => s.type === "STALE_LINK")).toEqual([]);

  // Approved + described requirement must NOT flag UNCLEAR_REQUIREMENT
  // (regression: lifecycle lives in payload.lifecycle, not *Status).
  const detectApproved = await request.post(`${API}/roadmaps/${roadmapId}/risks/detect`, {
    headers,
    data: {},
  });
  expect(detectApproved.status()).toBe(201);
  const risksApproved = (await detectApproved.json()) as Array<{ riskKey: string }>;
  expect(risksApproved.some((r) => r.riskKey === `UNCLEAR_REQUIREMENT:${reqId}`)).toBe(false);

  // Phase 2: requirement leaves MVP scope.
  const versionBefore = (
    (await (await request.get(`${API}/roadmap-items/${checkoutId}`, { headers })).json()) as {
      version: number;
    }
  ).version;
  // "Removed from MVP scope" in 3.8 lifecycle terms: APPROVED -> SUPERSEDED.
  const oosRes = await request.patch(`${API}/requirements/${reqId}`, {
    headers,
    data: { lifecycle: "SUPERSEDED", expectedVersion: 4 },
  });
  expect(oosRes.status(), "SUPERSEDED walk").toBe(200);

  const report2 = (await (
    await request.get(`${API}/requirements/${reqId}/roadmap-impact`, { headers })
  ).json()) as ImpactReport;
  const rm2 = report2.roadmaps[0]!;
  expect(rm2.affectedMilestones.map((m) => m.title)).toContain("MVP Launch");
  expect(rm2.staleLinks).toEqual([
    expect.objectContaining({ itemId: checkoutId, requirementId: reqId }),
  ]);
  expect(
    report2.suggestions.some((s) => s.type === "REVIEW_SCOPE" && s.itemId === checkoutId),
  ).toBe(true);
  expect(report2.suggestions.some((s) => s.type === "STALE_LINK" && s.itemId === checkoutId)).toBe(
    true,
  );

  // Canonical roadmap untouched by analysis (version intact).
  const versionAfter = (
    (await (await request.get(`${API}/roadmap-items/${checkoutId}`, { headers })).json()) as {
      version: number;
    }
  ).version;
  expect(versionAfter).toBe(versionBefore);

  // Preview endpoint agrees.
  const previewRes = await request.post(`${API}/roadmaps/${roadmapId}/impact-preview`, {
    headers,
    data: { requirementIds: [reqId] },
  });
  expect(previewRes.status()).toBe(201);
  const preview = (await previewRes.json()) as ImpactReport;
  expect(preview.roadmaps[0]?.affectedItems.map((i) => i.itemId)).toContain(checkoutId);
  expect(preview.suggestions.some((s) => s.type === "REVIEW_SCOPE")).toBe(true);

  // Unknown requirement -> 404.
  const missing = await request.get(`${API}/requirements/cmissing000000000000000/roadmap-impact`, {
    headers,
  });
  expect(missing.status()).toBe(404);

  // Stale link now surfaces in risk detection (3.9.17 -> 3.9.14 signal).
  const detectRes = await request.post(`${API}/roadmaps/${roadmapId}/risks/detect`, {
    headers,
    data: {},
  });
  expect(detectRes.status()).toBe(201);
  const risks = (await detectRes.json()) as Array<{ riskKey: string; severity: string }>;
  const stale = risks.find((r) => r.riskKey === `STALE_LINK:${checkoutId}:${reqId}`);
  expect(stale, "STALE_LINK risk").toBeTruthy();
  expect(stale!.severity).toBe("MEDIUM");

  // UI: impact panel names the item and milestone.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 15_000 });
  await explorer
    .getByRole("button", { name: "Living Roadmap", exact: true })
    .click({ timeout: 20_000 });

  const panel = page.getByLabel("Roadmap impact", { exact: true });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await panel.getByLabel(/impact requirement/i).selectOption({ index: 1 }, { timeout: 10_000 });
  await panel.getByRole("button", { name: /analyze impact/i }).click({ timeout: 20_000 });
  await expect(panel).toContainText("Checkout", { timeout: 20_000 });
  await expect(panel).toContainText("MVP Launch", { timeout: 15_000 });
  await expect(panel).toContainText(/REVIEW_SCOPE/, { timeout: 15_000 });
});

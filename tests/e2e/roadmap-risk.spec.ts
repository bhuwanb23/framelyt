import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.9.14 (Wave H) — risk intelligence: deterministic detection
 * (dependency bottleneck, unestimated work, missing ownership, unclear
 * requirement, capacity overload), idempotent re-detection with
 * occurrence counting, review status/owner/mitigation persistence,
 * and the risk panel UI.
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

test("roadmap risks: detect bottleneck/unestimated/ownership/requirement/capacity, idempotent upsert, review patch, panel UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `rm-h-${stamp}@example.com`;
  const wsName = `RmH WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Roadmap H User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Risk Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Risk Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  // Roadmap via API.
  const roadmapRes = await request.post(`${API}/projects/${projectId}/roadmaps`, {
    headers,
    data: { title: "Risk Roadmap" },
  });
  expect(roadmapRes.status()).toBe(201);
  const roadmapId = ((await roadmapRes.json()) as { id: string }).id;

  // "Authentication integration": unestimated, IN_PROGRESS, ownerless,
  // and the root of a 3-deep dependent chain (bottleneck blueprint example).
  const authRes = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
    headers,
    data: { roadmapId, title: "Authentication integration", itemType: "FEATURE" },
  });
  expect(authRes.status()).toBe(201);
  const auth = (await authRes.json()) as { id: string; version: number };
  const authPatch = await request.patch(`${API}/roadmap-items/${auth.id}`, {
    headers,
    data: { planningStatus: "IN_PROGRESS", expectedVersion: auth.version },
  });
  expect(authPatch.status()).toBe(200);

  async function makeDependent(title: string, dependsOnId: string): Promise<string> {
    const res = await request.post(`${API}/projects/${projectId}/roadmap-items`, {
      headers,
      data: {
        roadmapId,
        title,
        itemType: "FEATURE",
        estimateValue: 2,
        estimateUnit: "PERSON_DAYS",
        ownerId: "owner-1",
      },
    });
    expect(res.status(), title).toBe(201);
    const id = ((await res.json()) as { id: string }).id;
    const dep = await request.post(`${API}/roadmap-items/${id}/dependencies`, {
      headers,
      data: { targetId: dependsOnId, direction: "DEPENDS_ON" },
    });
    expect(dep.status(), `dep ${title}`).toBe(201);
    return id;
  }

  const accountsId = await makeDependent("User accounts", auth.id);
  const billingId = await makeDependent("Billing", accountsId);
  await makeDependent("Reporting", billingId);

  // Draft requirement linked from User accounts -> UNCLEAR_REQUIREMENT.
  const reqRes = await request.post(`${API}/projects/${projectId}/requirements`, {
    headers,
    data: {
      title: "Billing must invoice monthly",
      description: "The system shall invoice customers monthly.",
      criteriaException: true,
    },
  });
  expect(reqRes.status()).toBe(201);
  const reqId = ((await reqRes.json()) as { id: string }).id;
  const linkRes = await request.post(`${API}/roadmap-items/${accountsId}/links`, {
    headers,
    data: { targetId: reqId, linkType: "IMPLEMENTS" },
  });
  expect(linkRes.status()).toBe(201);

  // Capacity plan: user-9 available 2, committed 5 in week of 2026-01-05.
  const planRes = await request.post(`${API}/projects/${projectId}/capacity-plans`, {
    headers,
    data: { name: "Risk Capacity" },
  });
  expect(planRes.status()).toBe(201);
  const planId = ((await planRes.json()) as { id: string }).id;
  for (const [kind, value] of [
    ["AVAILABILITY", 2],
    ["COMMITMENT", 5],
  ] as const) {
    const entryRes = await request.post(`${API}/capacity-plans/${planId}/entries`, {
      headers,
      data: { userId: "user-9", periodStart: "2026-01-05", kind, value },
    });
    expect(entryRes.status(), kind).toBe(201);
  }

  // Anon cannot list risks.
  const anon = await request.get(`${API}/roadmaps/${roadmapId}/risks`);
  expect(anon.status()).toBe(401);

  // Detect #1 (with capacity plan).
  const detect1 = await request.post(`${API}/roadmaps/${roadmapId}/risks/detect`, {
    headers,
    data: { capacityPlanId: planId },
  });
  expect(detect1.status()).toBe(201);
  const risks1 = (await detect1.json()) as Array<{
    id: string;
    riskKey: string;
    severity: string;
    status: string;
    occurrenceCount: number;
    evidenceItemIds: string[];
    evidenceRequirementIds: string[];
  }>;
  const byKey1 = new Map(risks1.map((r) => [r.riskKey, r]));

  const bottleneck = byKey1.get(`DEPENDENCY_BOTTLENECK:${auth.id}`);
  expect(bottleneck, "bottleneck risk").toBeTruthy();
  expect(bottleneck!.severity).toBe("HIGH");
  expect(bottleneck!.evidenceItemIds).toContain(auth.id);
  expect(bottleneck!.evidenceItemIds.length).toBeGreaterThanOrEqual(4);

  const unestimated = byKey1.get(`UNESTIMATED_WORK:${auth.id}`);
  expect(unestimated?.severity).toBe("MEDIUM");

  expect(byKey1.get(`MISSING_OWNERSHIP:${auth.id}`)).toBeTruthy();

  const unclear = byKey1.get(`UNCLEAR_REQUIREMENT:${reqId}`);
  expect(unclear, "unclear requirement risk").toBeTruthy();
  expect(unclear!.evidenceRequirementIds).toContain(reqId);
  expect(unclear!.evidenceItemIds).toContain(accountsId);

  const capacityRisk = byKey1.get("CAPACITY_OVERLOAD:user-9:2026-01-05");
  expect(capacityRisk, "capacity overload risk").toBeTruthy();
  expect(capacityRisk!.severity).toBe("HIGH");

  // Detect #2: same row id, occurrenceCount increments (idempotent upsert).
  const detect2 = await request.post(`${API}/roadmaps/${roadmapId}/risks/detect`, {
    headers,
    data: {},
  });
  expect(detect2.status()).toBe(201);
  const risks2 = (await detect2.json()) as typeof risks1;
  const bottleneck2 = risks2.find((r) => r.riskKey === `DEPENDENCY_BOTTLENECK:${auth.id}`);
  expect(bottleneck2?.id).toBe(bottleneck!.id);
  expect(bottleneck2?.occurrenceCount).toBe(2);

  // Review patch persists.
  const patchRes = await request.patch(`${API}/roadmaps/${roadmapId}/risks/${bottleneck!.id}`, {
    headers,
    data: {
      status: "ACKNOWLEDGED",
      ownerId: "owner-42",
      mitigation: "Split auth into phased deliverables",
    },
  });
  expect(patchRes.status()).toBe(200);
  const patched = (await patchRes.json()) as {
    status: string;
    ownerId: string | null;
    mitigation: string | null;
  };
  expect(patched.status).toBe("ACKNOWLEDGED");
  expect(patched.ownerId).toBe("owner-42");
  expect(patched.mitigation).toBe("Split auth into phased deliverables");

  const listRes = await request.get(`${API}/roadmaps/${roadmapId}/risks`, { headers });
  expect(listRes.status()).toBe(200);
  const listed = (await listRes.json()) as Array<{ id: string; status: string }>;
  expect(listed.find((r) => r.id === bottleneck!.id)?.status).toBe("ACKNOWLEDGED");

  // UI: open Roadmaps, select roadmap, risk panel shows detected risks.
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Roadmaps", exact: true })
    .click({ timeout: 20_000 });
  const explorer = page.getByLabel("Roadmap explorer", { exact: true });
  await expect(explorer).toBeVisible({ timeout: 15_000 });
  await explorer
    .getByRole("button", { name: "Risk Roadmap", exact: true })
    .click({ timeout: 20_000 });

  const panel = page.getByLabel("Roadmap risks", { exact: true });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await panel.getByRole("button", { name: /detect risks/i }).click({ timeout: 20_000 });
  await expect(panel).toContainText(/Dependency bottleneck: Authentication integration/, {
    timeout: 20_000,
  });
  await expect(panel).toContainText(/ACKNOWLEDGED/, { timeout: 15_000 });
});

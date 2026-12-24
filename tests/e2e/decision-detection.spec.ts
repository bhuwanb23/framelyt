import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.13 (Wave A2) — change detection: deterministic scan over
 * recorded decision revisions (cosmetic edits filtered, material
 * edits queued), idempotent rescan, AI classification as a stored
 * suggestion, confirm/dismiss review flow, authz classes, panel UI.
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

interface Detection {
  id: string;
  materiality: string;
  category: string | null;
  status: string;
  entityId: string | null;
  fieldChanges: Array<{ field: string; kind: string }>;
  aiClassification: { materiality?: string; note?: string } | null;
}

test("change detection: scan, classify, review queue, authz, UI", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-a2-${stamp}@example.com`;
  const wsName = `DecA2 WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Detection A2 User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Detection Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Detection Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const workspaceId = (
    (await (await request.get(`${API}/workspaces`, { headers: owner })).json()) as Array<{
      id: string;
      name: string;
    }>
  ).find((w) => w.name === wsName)!.id;

  const viewer = await signupViaApi("Detection Viewer", `dec-a2-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-a2-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Detection Outsider", `dec-a2-out-${stamp}@example.com`);

  // Decision with a cosmetic edit, then a material title edit.
  const decRes = await request.post(`${API}/projects/${projectId}/decisions`, {
    headers: owner,
    data: {
      title: "Launch WhatsApp notifications in Phase 2",
      question: "When should WhatsApp notifications ship?",
      choice: "Phase 2, behind feature flag",
      description: "Beta cohort only, opt-in.",
    },
  });
  expect(decRes.status()).toBe(201);
  const decision = (await decRes.json()) as { id: string; version: number };

  const cosmetic = await request.patch(`${API}/decisions/${decision.id}`, {
    headers: owner,
    data: { description: "beta cohort only opt in", expectedVersion: decision.version },
  });
  expect(cosmetic.status()).toBe(200);
  const afterCosmetic = (await cosmetic.json()) as { version: number };

  const material = await request.patch(`${API}/decisions/${decision.id}`, {
    headers: owner,
    data: { title: "Drop WhatsApp from Phase 2", expectedVersion: afterCosmetic.version },
  });
  expect(material.status()).toBe(200);

  // Scan: exactly one MATERIAL detection (cosmetic pair filtered).
  const scanRes = await request.post(`${API}/projects/${projectId}/change-detections/scan`, {
    headers: owner,
    data: {},
  });
  expect(scanRes.status()).toBe(201);
  const scan = (await scanRes.json()) as {
    scannedPairs: number;
    created: number;
    detections: Detection[];
  };
  expect(scan.created).toBe(1);
  const det = scan.detections[0]!;
  expect(det.materiality).toBe("MATERIAL");
  expect(det.category).toBe("SCOPE");
  expect(det.status).toBe("OPEN");
  expect(det.entityId).toBe(decision.id);
  expect(det.fieldChanges.map((c) => c.field)).toContain("title");

  // Idempotent rescan.
  const rescan = (await (
    await request.post(`${API}/projects/${projectId}/change-detections/scan`, {
      headers: owner,
      data: {},
    })
  ).json()) as { created: number };
  expect(rescan.created).toBe(0);

  // List + get.
  const listed = (await (
    await request.get(`${API}/projects/${projectId}/change-detections`, { headers: owner })
  ).json()) as Detection[];
  expect(listed.some((d) => d.id === det.id)).toBe(true);
  const got = (await (
    await request.get(`${API}/change-detections/${det.id}`, { headers: owner })
  ).json()) as Detection;
  expect(got.id).toBe(det.id);

  // AI classification: stored suggestion, verdict + status unchanged.
  const aiRes = await request.post(`${API}/change-detections/${det.id}/ai-classify`, {
    headers: owner,
    data: {},
  });
  expect(aiRes.status()).toBe(201);
  const aiDet = (await aiRes.json()) as Detection;
  expect(aiDet.materiality).toBe("MATERIAL");
  expect(aiDet.status).toBe("OPEN");
  expect(aiDet.aiClassification?.materiality).toBe("MATERIAL");

  // Viewer cannot scan; outsider cannot list.
  expect(
    (
      await request.post(`${API}/projects/${projectId}/change-detections/scan`, {
        headers: viewer,
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.get(`${API}/projects/${projectId}/change-detections`, { headers: outsider })
    ).status(),
  ).toBe(404);

  // Confirm with reviewer override, then a fresh material edit → dismiss.
  const confRes = await request.post(`${API}/change-detections/${det.id}/confirm`, {
    headers: owner,
    data: { materiality: "CRITICAL" },
  });
  expect(confRes.status()).toBe(201);
  const confirmed = (await confRes.json()) as Detection;
  expect(confirmed.status).toBe("CONFIRMED");
  expect(confirmed.materiality).toBe("CRITICAL");

  const vNow = ((await material.json()) as { version: number }).version;
  const edit2 = await request.patch(`${API}/decisions/${decision.id}`, {
    headers: owner,
    data: { title: "WhatsApp Phase 3 candidate", expectedVersion: vNow },
  });
  expect(edit2.status()).toBe(200);
  await request.post(`${API}/projects/${projectId}/change-detections/scan`, {
    headers: owner,
    data: {},
  });
  const openList = (await (
    await request.get(`${API}/projects/${projectId}/change-detections?status=OPEN`, {
      headers: owner,
    })
  ).json()) as Detection[];
  const second = openList.find((d) => d.id !== det.id);
  expect(second).toBeTruthy();
  const disRes = await request.post(`${API}/change-detections/${second!.id}/dismiss`, {
    headers: owner,
    data: { reason: "Tracked by CR instead" },
  });
  expect(disRes.status()).toBe(201);
  expect(((await disRes.json()) as Detection).status).toBe("DISMISSED");

  // UI: detection panel renders in the Decisions studio.
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.locator('section[aria-label="Change detections"]');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/CRITICAL/).first()).toBeVisible({ timeout: 20_000 });
  await panel.getByRole("button", { name: "Scan for changes" }).click({ timeout: 20_000 });
  await expect(panel.getByText(/Scan complete/)).toBeVisible({ timeout: 20_000 });
});

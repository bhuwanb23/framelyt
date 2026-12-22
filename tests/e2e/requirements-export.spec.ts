import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave F (3.8.18–3.8.19) — export & handoff: deterministic
 * Markdown/CSV/JSON exports (baseline scope freezes the approved snapshot),
 * handoff documents created in Document Studio with live requirement
 * reference blocks, and the stable Roadmap/Task integration read contract.
 * Seeded via API so the studio mounts onto current server truth; the export
 * and handoff actions themselves run through the UI.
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

test("requirements export: JSON/CSV, frozen baseline scope, handoff document, integration contract", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `req-f-${stamp}@example.com`;
  const wsName = `ReqF WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Req F User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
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

  // ---- Seed via API: A (approved + baselined, then edited), B, dep, evidence.
  type Req = { id: string; key: string; version: number };
  const createRes = await request.post(`${API}/projects/${projectId}/requirements`, {
    headers,
    data: {
      title: "Patient books an appointment",
      description: "The system shall let a patient book an appointment in under a minute.",
      reqType: "FUNCTIONAL",
    },
  });
  expect(createRes.status()).toBe(201);
  const reqA = (await createRes.json()) as Req;
  const createB = await request.post(`${API}/projects/${projectId}/requirements`, {
    headers,
    data: {
      title: "Clinic sends confirmation",
      description: "The system shall email the patient a confirmation after booking.",
      reqType: "FUNCTIONAL",
    },
  });
  const reqB = (await createB.json()) as Req;

  const depRes = await request.post(`${API}/requirements/${reqA.id}/dependencies`, {
    headers,
    data: { targetId: reqB.id, type: "DEPENDS_ON" },
  });
  expect(depRes.status()).toBe(201);
  const evRes = await request.post(`${API}/requirements/${reqA.id}/evidence`, {
    headers,
    data: {
      sourceLocation: "Interview #12",
      excerpt: "Patients abandon slow booking flows.",
      verificationStatus: "SUPPORTED",
    },
  });
  expect(evRes.status()).toBe(201);

  let cur = reqA;
  const critRes = await request.patch(`${API}/requirements/${reqA.id}`, {
    headers,
    data: {
      expectedVersion: cur.version,
      acceptanceCriteria: [
        {
          id: `c-${stamp}`,
          format: "GIVEN_WHEN_THEN",
          text: "Given a patient, when they pick a slot, then booking completes.",
          status: "PENDING",
          verificationMethod: "TEST",
        },
      ],
    },
  });
  cur = (await critRes.json()) as Req;
  for (const lifecycle of ["SUBMITTED", "IN_REVIEW", "APPROVED"]) {
    const step = await request.patch(`${API}/requirements/${reqA.id}`, {
      headers,
      data: { expectedVersion: cur.version, lifecycle },
    });
    expect(step.status(), lifecycle).toBe(200);
    cur = (await step.json()) as Req;
  }
  const blRes = await request.post(`${API}/projects/${projectId}/requirements/baselines`, {
    headers,
    data: { name: "MVP v1.0", versionLabel: "v1.0" },
  });
  expect(blRes.status()).toBe(201);
  const editRes = await request.patch(`${API}/requirements/${reqA.id}`, {
    headers,
    data: {
      expectedVersion: cur.version,
      description: "The system shall let a patient book in under thirty seconds.",
    },
  });
  expect(editRes.status()).toBe(200);

  // ---- Studio UI: export panel over the seeded project.
  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Requirements", exact: true })
    .click({ timeout: 20_000 });
  const workspace = page.getByLabel(/requirements workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const workbench = workspace.getByLabel(/requirements workbench/i);
  const exportPanel = workbench.getByLabel("Requirements export", { exact: true });
  await expect(exportPanel).toBeVisible({ timeout: 15_000 });

  const baselineSelect = exportPanel.getByLabel("Export baseline", { exact: true });
  await expect(baselineSelect).toContainText("MVP v1.0 (v1.0)", { timeout: 15_000 });
  await exportPanel
    .getByLabel("Export format", { exact: true })
    .selectOption("JSON", { timeout: 20_000 });
  await baselineSelect.selectOption({ label: "MVP v1.0 (v1.0)" }, { timeout: 20_000 });

  const frozenWait = page.waitForResponse(
    (r) => r.request().method() === "POST" && /\/requirements\/export$/.test(r.url()),
    { timeout: 30_000 },
  );
  await exportPanel.getByRole("button", { name: "Export requirements" }).click({ timeout: 20_000 });
  const frozenRes = await frozenWait;
  expect(frozenRes.status()).toBe(201);
  const frozenBody = (await frozenRes.json()) as { content: string; itemCount: number };
  const frozen = JSON.parse(frozenBody.content) as {
    items: Array<{ key: string; statement: string; criteria: unknown[]; dependencyKeys: string[] }>;
  };
  expect(frozenBody.itemCount).toBe(1); // baseline froze only the APPROVED requirement
  const frozenA = frozen.items.find((i) => i.key === "REQ-001");
  expect(frozenA?.statement).toContain("under a minute");
  expect(frozenA?.criteria.length).toBe(1);
  expect(frozenA?.dependencyKeys).toContain("REQ-002");
  await expect(exportPanel).toContainText("Exported 1 requirement(s) as JSON", {
    timeout: 15_000,
  });

  // Current-scope export reflects the post-baseline edit.
  await baselineSelect.selectOption("", { timeout: 20_000 });
  const currentWait = page.waitForResponse(
    (r) => r.request().method() === "POST" && /\/requirements\/export$/.test(r.url()),
    { timeout: 30_000 },
  );
  await exportPanel.getByRole("button", { name: "Export requirements" }).click({ timeout: 20_000 });
  const currentRes = await currentWait;
  const currentBody = (await currentRes.json()) as { content: string };
  const current = JSON.parse(currentBody.content) as {
    items: Array<{ key: string; statement: string }>;
  };
  expect(current.items.find((i) => i.key === "REQ-001")?.statement).toContain("thirty seconds");

  // Handoff document via UI → Document Studio document with live references.
  await exportPanel
    .getByLabel("Handoff kind", { exact: true })
    .selectOption("TRACEABILITY_MATRIX", { timeout: 20_000 });
  await exportPanel
    .getByRole("button", { name: "Create handoff document" })
    .click({ timeout: 20_000 });
  await expect(exportPanel).toContainText("Created “Traceability matrix”", { timeout: 20_000 });

  const docsRes = await request.get(`${API}/projects/${projectId}/documents`, { headers });
  expect(docsRes.status()).toBe(200);
  const docs = (await docsRes.json()) as Array<{ id: string; artifactId: string; title: string }>;
  const handoff = docs.find((d) => d.title === "Traceability matrix");
  expect(handoff).toBeTruthy();
  const docRes = await request.get(`${API}/documents/${handoff!.artifactId}`, { headers });
  expect(docRes.status()).toBe(200);
  const doc = (await docRes.json()) as { content: string };
  expect(doc.content).toContain("Interview #12");
  expect(doc.content).toContain(reqA.id); // live reference block to the canonical requirement

  // Integration contract (Roadmap/Task read surface).
  const integRes = await request.get(`${API}/projects/${projectId}/requirements/integration`, {
    headers,
  });
  expect(integRes.status()).toBe(200);
  const integ = (await integRes.json()) as {
    items: Array<{ key: string; dependencyKeys: string[]; dependentKeys: string[] }>;
  };
  expect(integ.items.find((i) => i.key === "REQ-001")?.dependencyKeys).toContain("REQ-002");
  expect(integ.items.find((i) => i.key === "REQ-002")?.dependentKeys).toContain("REQ-001");

  // Anonymous exports are rejected.
  const anon = await request.post(`${API}/projects/${projectId}/requirements/export`, {
    data: { format: "JSON" },
  });
  expect(anon.status()).toBe(401);
});

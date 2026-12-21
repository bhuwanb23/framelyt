import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.8 Wave C (3.8.9–3.8.12) — quality intelligence, duplicate/conflict
 * detection + merge, dependency management (cycle rejection), evidence &
 * traceability (fake provider; deterministic presets guarantee the verdicts).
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

test("requirements intelligence: quality, dedupe merge, dependencies, evidence", async ({
  page,
  request,
}) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `req-c-${stamp}@example.com`;
  const wsName = `ReqC WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Req C User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Intelligence Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Intelligence Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Requirements", exact: true })
    .click({ timeout: 20_000 });
  const workspace = page.getByLabel(/requirements workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/requirements navigator/i);
  const workbench = workspace.getByLabel(/requirements workbench/i);
  const list = navigator.getByLabel(/requirement list/i);

  // Type character-by-character: Playwright fill() can leave React state
  // stale when a background list refetch re-renders mid-fill, which made
  // the create submit silently no-op. pressSequentially drives real
  // input events so controlled state always matches the DOM value.
  async function fillTyped(locator: ReturnType<Page["getByLabel"]>, value: string): Promise<void> {
    await locator.click({ timeout: 20_000 });
    await locator.press("Control+A");
    await locator.pressSequentially(value, { timeout: 20_000 });
    await expect(locator).toHaveValue(value, { timeout: 15_000 });
  }

  async function createViaNavigator(
    title: string,
    description: string,
    expectedKey: string,
  ): Promise<void> {
    await fillTyped(navigator.getByLabel(/requirement title/i), title);
    await fillTyped(navigator.getByLabel(/requirement description/i), description);
    const posted = page.waitForResponse(
      (r) => r.request().method() === "POST" && /\/requirements$/.test(r.url()),
      { timeout: 30_000 },
    );
    await navigator.getByRole("button", { name: /create requirement/i }).click({ timeout: 20_000 });
    const res = await posted;
    expect(res.status()).toBe(201);
    const created = (await res.json()) as { key: string };
    expect(created.key).toBe(expectedKey);
    await expect(list).toContainText(title, { timeout: 15_000 });
    // The search box still holds this title and would hide later creates;
    // clearing it refetches the full list (REQ-001 is always present).
    await navigator.getByLabel(/search requirements/i).fill("");
    await expect(list).toContainText("REQ-001", { timeout: 15_000 });
  }

  // REQ-001 A (obligation), REQ-002 B (its negation), REQ-003 C (A's title twin), REQ-004 D (vague)
  await createViaNavigator(
    "Users must verify email before dashboard access",
    "Users must verify their email before accessing the dashboard.",
    "REQ-001",
  );
  await createViaNavigator(
    "Dashboard access without email verification",
    "Users can access the dashboard immediately after registration without email verification.",
    "REQ-002",
  );
  await createViaNavigator(
    "Users must verify email before dashboard access",
    "Email verification is required prior to dashboard access.",
    "REQ-003",
  );
  await createViaNavigator(
    "Fast booking",
    "The app should be very fast and easy to use.",
    "REQ-004",
  );

  // ---- Quality on the vague requirement ----
  await list.getByRole("button", { name: /Fast booking/ }).click({ timeout: 20_000 });
  const qualityPanel = workbench.getByLabel(/quality analysis/i);
  await qualityPanel
    .getByRole("button", { name: /run quality analysis/i })
    .click({ timeout: 20_000 });
  await expect(qualityPanel).toContainText("No rationale recorded", { timeout: 60_000 });
  await expect(qualityPanel).toContainText("Vague or subjective term");
  await expect(qualityPanel).toContainText("No acceptance criteria");
  await qualityPanel
    .getByRole("button", { name: "Resolve finding No rationale recorded" })
    .click({ timeout: 20_000 });
  await expect(
    qualityPanel.getByRole("button", { name: "Reopen finding No rationale recorded" }),
  ).toBeVisible({ timeout: 15_000 });

  // ---- Dedupe scan: duplicate + conflict presets, then merge ----
  const dedupePanel = workbench.getByLabel(/duplicate and conflict scan/i);
  await dedupePanel
    .getByRole("button", { name: /scan for duplicates and conflicts/i })
    .click({ timeout: 20_000 });
  await expect(dedupePanel).toContainText("REQ-001 vs REQ-003", { timeout: 60_000 });
  await expect(dedupePanel).toContainText("DUPLICATE");
  await expect(dedupePanel).toContainText("CONFLICT");
  await dedupePanel
    .getByLabel("Resolution for REQ-001 vs REQ-003", { exact: true })
    .selectOption("MERGED");
  await dedupePanel
    .getByRole("button", { name: "Apply resolution for REQ-001 vs REQ-003" })
    .click({ timeout: 20_000 });
  await expect(dedupePanel).toContainText("MERGED", { timeout: 15_000 });

  // ---- Dependencies: add, cycle rejection, remove ----
  const depsPanel = workbench.getByLabel(/requirement dependencies/i);
  await list.getByRole("button", { name: /Fast booking/ }).click({ timeout: 20_000 });
  await depsPanel.getByLabel(/depends on requirement/i).selectOption({
    label: "REQ-001 Users must verify email before dashboard access",
  });
  await depsPanel.getByLabel(/dependency type/i).selectOption("DEPENDS_ON");
  await depsPanel.getByRole("button", { name: /add dependency/i }).click({ timeout: 20_000 });
  await expect(depsPanel).toContainText("DEPENDS_ON → REQ-001", { timeout: 15_000 });

  // Cycle: REQ-001 depends on REQ-004 would close the loop.
  await list
    .getByRole("button", { name: /Users must verify email before dashboard access/ })
    .first()
    .click({ timeout: 20_000 });
  await depsPanel.getByLabel(/depends on requirement/i).selectOption({
    label: "REQ-004 Fast booking",
  });
  await depsPanel.getByRole("button", { name: /add dependency/i }).click({ timeout: 20_000 });
  await expect(depsPanel.getByRole("alert")).toContainText(/Could not add/, { timeout: 15_000 });

  // Remove the original dependency from REQ-004.
  await list.getByRole("button", { name: /Fast booking/ }).click({ timeout: 20_000 });
  await depsPanel
    .getByRole("button", { name: "Remove dependency DEPENDS_ON to REQ-001" })
    .click({ timeout: 20_000 });
  await expect(depsPanel).not.toContainText("DEPENDS_ON → REQ-001", { timeout: 15_000 });

  // ---- Evidence on REQ-001 + matrix ----
  await list
    .getByRole("button", { name: /Users must verify email before dashboard access/ })
    .first()
    .click({ timeout: 20_000 });
  const tracePanel = workbench.getByLabel(/traceability matrix/i);
  const evidenceRegion = tracePanel.getByLabel(/requirement evidence/i);
  await fillSettled(evidenceRegion.getByLabel(/evidence source location/i), "Interview #12");
  await fillSettled(
    evidenceRegion.getByLabel(/evidence excerpt/i),
    "must verify before dashboard access",
  );
  await evidenceRegion.getByLabel(/evidence verification/i).selectOption("SUPPORTED");
  await evidenceRegion.getByRole("button", { name: /attach evidence/i }).click({ timeout: 20_000 });
  await expect(evidenceRegion).toContainText("Interview #12", { timeout: 15_000 });
  await expect(tracePanel).toContainText("REQ-001");

  // ---- API spot-checks ----
  const listRes = await request.get(`${API}/projects/${projectId}/requirements`, { headers });
  const rows = (await listRes.json()) as Array<{ id: string; key: string }>;
  const byKey = new Map(rows.map((r) => [r.key, r.id]));
  const reqD = byKey.get("REQ-004")!;
  const reqA = byKey.get("REQ-001")!;
  // REQ-003 was archived by the merge, so the default list excludes it.
  const archivedRes = await request.get(
    `${API}/projects/${projectId}/requirements?lifecycle=ARCHIVED`,
    { headers },
  );
  const archivedRows = (await archivedRes.json()) as Array<{ id: string; key: string }>;
  const reqC = archivedRows.find((r) => r.key === "REQ-003")!.id;

  const analysesRes = await request.get(`${API}/requirements/${reqD}/quality-analyses`, {
    headers,
  });
  const analyses = (await analysesRes.json()) as Array<{
    deterministicCount: number;
    findings: Array<{ title: string; status: string }>;
  }>;
  expect(analyses[0]?.deterministicCount).toBeGreaterThanOrEqual(3);
  expect(analyses[0]?.findings.find((f) => f.title === "No rationale recorded")?.status).toBe(
    "RESOLVED",
  );

  const scanRes = await request.get(`${API}/projects/${projectId}/requirements/dedupe`, {
    headers,
  });
  const scan = (await scanRes.json()) as {
    pairs: Array<{
      aKey: string;
      bKey: string;
      kind: string;
      resolution: string;
      mergedIntoId: string | null;
    }>;
  };
  const dupPair = scan.pairs.find((p) => p.aKey === "REQ-001" && p.bKey === "REQ-003");
  expect(dupPair?.kind).toBe("DUPLICATE");
  expect(dupPair?.resolution).toBe("MERGED");
  expect(dupPair?.mergedIntoId).toBe(reqA);
  expect(scan.pairs.some((p) => p.kind === "CONFLICT")).toBe(true);

  const reqCRes = await request.get(`${API}/requirements/${reqC}`, { headers });
  const reqCBody = (await reqCRes.json()) as { lifecycle: string };
  expect(reqCBody.lifecycle).toBe("ARCHIVED");

  const matrixRes = await request.get(`${API}/projects/${projectId}/requirements/traceability`, {
    headers,
  });
  const matrix = (await matrixRes.json()) as Array<{
    key: string;
    evidenceCount: number;
    missingLinks: string[];
  }>;
  const rowA = matrix.find((r) => r.key === "REQ-001");
  expect(rowA?.evidenceCount).toBe(1);
  expect(rowA?.missingLinks).toContain("CRITERIA");
  expect(rowA?.missingLinks).not.toContain("EVIDENCE");
});

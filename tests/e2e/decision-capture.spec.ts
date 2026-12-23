import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.11.4 (Wave D) — capture & extraction on the fake provider:
 * deterministic candidates (1 EXPLICIT_DECISION + 1 RECOMMENDATION),
 * confirm creates only the explicit draft with provenance, the
 * recommendation is skipped with a reason and never becomes a
 * decision; viewer extract 201 / confirm 403, outsider 404; capture
 * panel UI extract → confirm flow.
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

interface Candidate {
  title: string;
  classification: string;
}

test("decision capture: extract → classify → confirm (recommendation skipped), panel UI", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `dec-d-${stamp}@example.com`;
  const wsName = `DecD WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Decision D User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Capture Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Capture Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const wsList = await request.get(`${API}/workspaces`, { headers: owner });
  const workspaces = (await wsList.json()) as Array<{ id: string; name: string }>;
  const workspaceId = workspaces.find((w) => w.name === wsName)!.id;
  const viewer = await signupViaApi("Decision D Viewer", `dec-d-viewer-${stamp}@example.com`);
  expect(
    (
      await request.post(`${API}/workspaces/${workspaceId}/members`, {
        headers: owner,
        data: { email: `dec-d-viewer-${stamp}@example.com`, role: "viewer" },
      })
    ).status(),
  ).toBe(201);
  const outsider = await signupViaApi("Decision D Outsider", `dec-d-out-${stamp}@example.com`);

  const sourceText =
    "Meeting notes: we decided on email magic-link sign-in. Someone suggested exploring WhatsApp later.";

  // Extract (owner): fake returns explicit + recommendation.
  const extractRes = await request.post(`${API}/projects/${projectId}/decisions/extract`, {
    headers: owner,
    data: { source: "MEETING_NOTES", sourceText, sourceRef: "Planning sync" },
  });
  expect(extractRes.status()).toBe(201);
  const extracted = (await extractRes.json()) as { candidates: Candidate[] };
  expect(extracted.candidates.length).toBeGreaterThanOrEqual(2);
  expect(extracted.candidates.map((c) => c.classification)).toContain("EXPLICIT_DECISION");
  expect(extracted.candidates.map((c) => c.classification)).toContain("RECOMMENDATION");

  // Viewer extract allowed (read-gated); outsider 404; anon 401.
  const viewerExtract = await request.post(`${API}/projects/${projectId}/decisions/extract`, {
    headers: viewer,
    data: { source: "MANUAL_INPUT", sourceText },
  });
  expect(viewerExtract.status()).toBe(201);
  const outsiderExtract = await request.post(`${API}/projects/${projectId}/decisions/extract`, {
    headers: outsider,
    data: { source: "MANUAL_INPUT", sourceText },
  });
  expect(outsiderExtract.status()).toBe(404);
  const anonExtract = await request.post(`${API}/projects/${projectId}/decisions/extract`, {
    data: { source: "MANUAL_INPUT", sourceText },
  });
  expect(anonExtract.status()).toBe(401);

  // Viewer confirm forbidden (writes drafts).
  const viewerConfirm = await request.post(
    `${API}/projects/${projectId}/decisions/capture/confirm`,
    {
      headers: viewer,
      data: { source: "MEETING_NOTES", candidates: extracted.candidates },
    },
  );
  expect(viewerConfirm.status()).toBe(403);

  // Confirm: only the explicit candidate becomes a draft.
  const confirmRes = await request.post(`${API}/projects/${projectId}/decisions/capture/confirm`, {
    headers: owner,
    data: { source: "MEETING_NOTES", sourceRef: "Planning sync", candidates: extracted.candidates },
  });
  expect(confirmRes.status()).toBe(201);
  const confirmed = (await confirmRes.json()) as {
    created: Array<{
      id: string;
      title: string;
      status: string;
      capture: { source: string; classification: string; sourceRef: string | null } | null;
    }>;
    skipped: Array<{ title: string; classification: string; reason: string }>;
  };
  expect(confirmed.created).toHaveLength(1);
  expect(confirmed.created[0]!.capture?.classification).toBe("EXPLICIT_DECISION");
  expect(confirmed.created[0]!.capture?.source).toBe("MEETING_NOTES");
  expect(confirmed.created[0]!.status).toBe("DRAFT");
  expect(confirmed.skipped.some((s) => s.classification === "RECOMMENDATION")).toBe(true);

  // The recommendation did NOT become a decision row.
  const listRes = await request.get(`${API}/projects/${projectId}/decisions`, { headers: owner });
  const all = (await listRes.json()) as Array<{ title: string }>;
  expect(all.some((d) => /WhatsApp/.test(d.title))).toBe(false);
  expect(all).toHaveLength(1);

  // UI: capture panel extract → confirm.
  await page.reload();
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("navigation", { name: /feature navigation/i })
    .getByRole("button", { name: "Decisions", exact: true })
    .click({ timeout: 20_000 });
  const panel = page.getByLabel("Decision capture", { exact: true });
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await fillSettled(panel.getByLabel("Capture source text", { exact: true }), sourceText);
  await panel.getByRole("button", { name: "Extract candidates", exact: true }).click({
    timeout: 20_000,
  });
  await expect(panel.getByText(/EXPLICIT_DECISION/)).toBeVisible({ timeout: 20_000 });
  await panel.getByRole("button", { name: "Confirm selected candidates", exact: true }).click({
    timeout: 20_000,
  });
  await expect(panel.getByText(/Created \d+ decision draft\(s\); skipped \d+/)).toBeVisible({
    timeout: 20_000,
  });
});

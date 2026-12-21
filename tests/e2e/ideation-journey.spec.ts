import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Stage 3.7 Wave G (3.7.19–3.7.20) — end-to-end journey with the fake
 * provider: raw idea → clarify → explore → brainstorm → challenge → compare
 * (+ human override) → priorities → assumptions/hypothesis/experiment →
 * visualize → research launch → convert → decision → comment → history,
 * plus the authz matrix (anon 401 / outsider 404 / viewer 403-on-writes).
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

async function signUpCookie(
  request: APIRequestContext,
  name: string,
  email: string,
): Promise<string> {
  const signUp = await request.post(`${API}/auth/sign-up/email`, {
    data: { name, email, password: "TestPass123!" },
    headers: { Origin: "http://localhost:3000" },
  });
  expect(signUp.ok()).toBeTruthy();
  return (signUp.headers()["set-cookie"] ?? "")
    .split(",")
    .map((part) => part.trim().split(";")[0])
    .filter(Boolean)
    .join("; ");
}

test("ideation journey: raw idea to decision, with authz matrix", async ({ page, request }) => {
  test.setTimeout(600_000);
  const stamp = Date.now();
  const email = `ideation-g-${stamp}@example.com`;
  const wsName = `IdeationG WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Ideation G User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/);

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Journey Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Journey Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible();
  const urlMatch = /\/workspace\/([^/]+)\/projects\/([^/]+)/.exec(page.url());
  const workspaceId = urlMatch?.[1] ?? "";
  const projectId = urlMatch?.[2] ?? "";
  expect(workspaceId).toBeTruthy();
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const featureNav = page.getByRole("navigation", { name: /feature navigation/i });
  await featureNav
    .getByRole("button", { name: "Ideation", exact: true })
    .click({ timeout: 20_000 });
  const workspace = page.getByLabel(/ideation workspace/i);
  await expect(workspace).toBeVisible({ timeout: 15_000 });
  const navigator = workspace.getByLabel(/ideation navigator/i);
  const workbench = workspace.getByLabel(/ideation workbench/i);

  // ---- 1. Capture raw idea ----
  await fillSettled(navigator.getByLabel(/idea title/i), "Dental booking assistant");
  await fillSettled(
    navigator.getByLabel(/raw description/i),
    "Small dental clinics lose receptionist hours to phone rebooking.",
  );
  await fillSettled(navigator.getByLabel(/problem area/i), "Appointment booking");
  await fillSettled(navigator.getByLabel(/target audience/i), "Small clinics");
  await navigator.getByRole("button", { name: /capture idea/i }).click({ timeout: 20_000 });
  await expect(workbench).toContainText("Dental booking assistant", { timeout: 15_000 });

  // ---- 2. Clarify (AI questions → answers → save) ----
  await workbench.getByRole("button", { name: /clarify with ai/i }).click({ timeout: 20_000 });
  const clarifyPreview = workbench.getByLabel(/clarification preview/i);
  await expect(clarifyPreview).toBeVisible({ timeout: 60_000 });
  await fillSettled(
    clarifyPreview.getByLabel(/answer 1/i),
    "Clinic receptionists at small clinics.",
  );
  await clarifyPreview.getByRole("button", { name: /save answers/i }).click({ timeout: 20_000 });
  await expect(workbench.getByLabel(/saved clarifications/i)).toContainText(
    "Clinic receptionists",
    { timeout: 15_000 },
  );

  const conceptsPanel = workbench.getByLabel(/idea concepts/i);

  // ---- 3. Explore (context-aware directions) ----
  await conceptsPanel.getByRole("button", { name: /explore with ai/i }).click({ timeout: 20_000 });
  const explorePanel = conceptsPanel.getByLabel(/explore preview/i);
  await expect(explorePanel).toBeVisible({ timeout: 60_000 });

  // ---- 4. Brainstorm → create Option A + B ----
  await conceptsPanel
    .getByRole("button", { name: /brainstorm alternatives/i })
    .click({ timeout: 20_000 });
  const brainstormPanel = conceptsPanel.getByLabel(/brainstorm preview/i);
  await expect(brainstormPanel).toBeVisible({ timeout: 60_000 });
  await conceptsPanel
    .getByRole("button", { name: /create selected concepts/i })
    .click({ timeout: 20_000 });
  await expect(conceptsPanel.getByLabel(/concept list/i)).toContainText("Option A (fake AI)", {
    timeout: 15_000,
  });
  await expect(conceptsPanel.getByLabel(/concept list/i)).toContainText("Option B (fake AI)");

  // Resolve live concept ids/titles via API (titles drive the panels below)
  const ideasRes = await request.get(`${API}/projects/${projectId}/ideas`, { headers });
  const ideas = (await ideasRes.json()) as Array<{ id: string }>;
  const ideaId = ideas[0]?.id ?? "";
  expect(ideaId).toBeTruthy();
  const conceptsRes = await request.get(`${API}/ideas/${ideaId}/concepts`, { headers });
  const concepts = (await conceptsRes.json()) as Array<{ id: string; title: string }>;
  const conceptA = concepts.find((c) => c.title.includes("Option A"));
  const conceptB = concepts.find((c) => c.title.includes("Option B"));
  expect(conceptA).toBeTruthy();
  expect(conceptB).toBeTruthy();

  // ---- 5. Challenge Mode on Option A ----
  const evaluatePanel = workbench.getByLabel(/evaluate concepts/i);
  await evaluatePanel
    .getByRole("button", { name: /challenge Option A/i })
    .click({ timeout: 20_000 });
  const findings = evaluatePanel.getByLabel(/challenge findings for Option A \(fake AI\)/i);
  await expect(findings).toBeVisible({ timeout: 60_000 });
  await expect(findings).toContainText(/Unproven willingness to pay/); // AI finding (fake)
  await expect(findings).toContainText(/No evidence attached/); // deterministic check

  // ---- 6. Compare A+B + human override ----
  await evaluatePanel.getByLabel(/compare Option A \(fake AI\)/i).click({ timeout: 20_000 });
  await evaluatePanel.getByLabel(/compare Option B \(fake AI\)/i).click({ timeout: 20_000 });
  await evaluatePanel.getByRole("button", { name: /run comparison/i }).click({ timeout: 20_000 });
  const results = evaluatePanel.getByLabel(/comparison results/i);
  await expect(results).toBeVisible({ timeout: 60_000 });
  const humanInput = results.getByRole("textbox", {
    name: /human score for Problem clarity on Option A/i,
  });
  await fillSettled(humanInput, "9");
  await results
    .getByRole("button", { name: /save human score for Problem clarity on Option A/i })
    .click({ timeout: 20_000 });
  await expect(results).toContainText(/You 9/, { timeout: 15_000 });

  // ---- 7. Validation: assumptions → hypothesis → experiment + learning ----
  const validationPanel = workbench.getByLabel(/validate concepts/i);
  const blockA = validationPanel.getByLabel("Validation for Option A (fake AI)", { exact: true });
  await blockA
    .getByRole("button", { name: /extract assumptions for Option A/i })
    .click({ timeout: 20_000 });
  const extractPanel = blockA.getByLabel(/assumption extraction preview for Option A/i);
  await expect(extractPanel).toBeVisible({ timeout: 60_000 });
  await extractPanel
    .getByRole("button", { name: /save extracted assumptions for Option A/i })
    .click({ timeout: 20_000 });
  await expect(
    blockA.getByLabel("Assumptions for Option A (fake AI)", { exact: true }),
  ).toContainText(/OPEN/, { timeout: 15_000 });

  await fillSettled(
    blockA.getByLabel(/new hypothesis for Option A \(fake AI\)/i),
    "Receptionists will delegate rebooking calls to the assistant",
  );
  await blockA
    .getByRole("button", { name: /add hypothesis to Option A/i })
    .click({ timeout: 20_000 });
  await expect(
    blockA.getByLabel("Hypotheses for Option A (fake AI)", { exact: true }),
  ).toContainText("delegate rebooking calls", { timeout: 15_000 });

  await blockA
    .getByRole("button", { name: /plan validation for Option A/i })
    .click({ timeout: 20_000 });
  const planPanel = blockA.getByLabel(/validation plan preview for Option A/i);
  await expect(planPanel).toBeVisible({ timeout: 60_000 });
  await planPanel
    .getByRole("button", { name: /save planned experiments for Option A/i })
    .click({ timeout: 20_000 });
  const experimentsRegion = blockA.getByLabel("Experiments for Option A (fake AI)", {
    exact: true,
  });
  await expect(experimentsRegion).toContainText("Fake validation experiment (test)", {
    timeout: 15_000,
  });
  await experimentsRegion
    .getByLabel(/experiment status for Fake validation experiment \(test\)/i)
    .selectOption("COMPLETED");
  await fillSettled(
    experimentsRegion.getByRole("textbox", {
      name: /learning for Fake validation experiment \(test\)/i,
    }),
    "3 of 5 receptionists described the same painful step unprompted.",
  );
  await experimentsRegion
    .getByRole("button", { name: /save learning for Fake validation experiment \(test\)/i })
    .click({ timeout: 20_000 });
  await expect(experimentsRegion).toContainText(/same painful step unprompted/, {
    timeout: 15_000,
  });

  // ---- 8. Priorities now reflect the completed experiment ----
  await evaluatePanel
    .getByRole("button", { name: /refresh priorities/i })
    .click({ timeout: 20_000 });
  const ranking = evaluatePanel.getByLabel(/priority ranking/i);
  await expect(ranking).toBeVisible({ timeout: 15_000 });
  await expect(ranking).toContainText(/Option A \(fake AI\)/);

  // ---- 9. Visualize + research launch + convert to DOCUMENT ----
  const panel = workbench.getByLabel(/canvas, evidence and conversion/i);
  const intBlockA = panel.getByLabel("Integrations for Option A (fake AI)", { exact: true });
  await intBlockA
    .getByRole("button", { name: /visualize Option A \(fake AI\) as mind map/i })
    .click({ timeout: 20_000 });
  await expect(intBlockA).toContainText(/Canvas linked/, { timeout: 15_000 });
  await panel
    .getByRole("button", { name: /launch research from this idea/i })
    .click({ timeout: 20_000 });
  await expect(panel).toContainText(/Research session created/, { timeout: 15_000 });

  await intBlockA
    .getByLabel(/conversion target for Option A \(fake AI\)/i)
    .selectOption("DOCUMENT");
  await intBlockA
    .getByRole("button", { name: /preview conversion for Option A/i })
    .click({ timeout: 20_000 });
  await expect(intBlockA.getByLabel(/conversion preview for Option A/i)).toContainText(
    /Product brief:/,
    { timeout: 15_000 },
  );
  await intBlockA
    .getByRole("button", { name: /confirm conversion for Option A/i })
    .click({ timeout: 20_000 });
  await expect(intBlockA).toContainText(/Converted artifact linked/, { timeout: 15_000 });

  // ---- 10. Decision SELECTED + comment (history panel) ----
  const historyPanel = workbench.getByLabel(/history, decisions and collaboration/i);
  const histBlockA = historyPanel.getByLabel("History for Option A (fake AI)", { exact: true });
  await expect(histBlockA).toBeVisible({ timeout: 15_000 });
  await histBlockA
    .getByLabel(/decision outcome for Option A \(fake AI\)/i)
    .selectOption("SELECTED");
  await fillSettled(
    histBlockA.getByLabel(/decision rationale for Option A \(fake AI\)/i),
    "Best wedge after challenge, comparison and one completed validation experiment.",
  );
  await histBlockA
    .getByRole("button", { name: /record decision for Option A \(fake AI\)/i })
    .click({ timeout: 20_000 });
  await expect(histBlockA.getByLabel(/decisions for Option A \(fake AI\)/i)).toContainText(
    /SELECTED\./,
    { timeout: 15_000 },
  );

  await fillSettled(historyPanel.getByLabel(/new comment/i), "Journey review: risks look covered.");
  await historyPanel.getByRole("button", { name: /post comment/i }).click({ timeout: 20_000 });
  await expect(historyPanel.getByLabel(/comments/i)).toContainText(
    "Journey review: risks look covered.",
    {
      timeout: 15_000,
    },
  );

  // ---- 11. Final API assertions across the whole arc ----
  const finalConceptsRes = await request.get(`${API}/ideas/${ideaId}/concepts`, { headers });
  const finalConcepts = (await finalConceptsRes.json()) as Array<{
    id: string;
    title: string;
    status: string;
    canvasArtifactId: string | null;
    convertedArtifactId: string | null;
  }>;
  const finalA = finalConcepts.find((c) => c.id === conceptA!.id);
  expect(finalA?.status).toBe("SELECTED");
  expect(finalA?.canvasArtifactId).toBeTruthy();
  expect(finalA?.convertedArtifactId).toBeTruthy();

  const decisionsRes = await request.get(`${API}/concepts/${conceptA!.id}/decisions`, { headers });
  const decisions = (await decisionsRes.json()) as Array<{ outcome: string }>;
  expect(decisions[0]?.outcome).toBe("SELECTED");

  const experimentsRes = await request.get(`${API}/concepts/${conceptA!.id}/experiments`, {
    headers,
  });
  const experiments = (await experimentsRes.json()) as Array<{
    status: string;
    learning: string | null;
  }>;
  expect(
    experiments.some((e) => e.status === "COMPLETED" && (e.learning ?? "").includes("unprompted")),
  ).toBe(true);

  const activityRes = await request.get(`${API}/ideas/${ideaId}/activity`, { headers });
  const actions = ((await activityRes.json()) as Array<{ action: string }>).map((a) => a.action);
  for (const expected of [
    "idea.created",
    "concept.evaluated",
    "concept.selected",
    "idea.converted",
  ]) {
    expect(actions).toContain(expected);
  }

  const prioritiesRes = await request.get(`${API}/ideas/${ideaId}/priorities`, { headers });
  const priorities = (await prioritiesRes.json()) as Array<{
    conceptId: string;
    drivers: string[];
  }>;
  const prioA = priorities.find((p) => p.conceptId === conceptA!.id);
  expect(prioA?.drivers.join(" ")).toContain("completed experiment");

  // ---- 12. Authz matrix (3.7.19): anon 401 / outsider 404 / viewer 403-on-writes ----
  const anonIdea = await request.get(`${API}/ideas/${ideaId}`);
  expect(anonIdea.status()).toBe(401);
  const anonPatch = await request.patch(`${API}/ideas/${ideaId}`, { data: { title: "x" } });
  expect(anonPatch.status()).toBe(401);
  const anonDecision = await request.post(`${API}/concepts/${conceptA!.id}/decisions`, {
    data: { outcome: "REJECTED", rationale: "anon" },
  });
  expect(anonDecision.status()).toBe(401);

  const outsiderEmail = `ideation-g-outsider-${stamp}@example.com`;
  const outsiderCookie = await signUpCookie(request, "Outsider", outsiderEmail);
  const outsiderHeaders = { Cookie: outsiderCookie };
  const outsiderList = await request.get(`${API}/projects/${projectId}/ideas`, {
    headers: outsiderHeaders,
  });
  expect(outsiderList.status()).toBe(404);
  const outsiderGet = await request.get(`${API}/ideas/${ideaId}`, { headers: outsiderHeaders });
  expect(outsiderGet.status()).toBe(404);
  const outsiderConcepts = await request.get(`${API}/ideas/${ideaId}/concepts`, {
    headers: outsiderHeaders,
  });
  expect(outsiderConcepts.status()).toBe(404);
  // Schema-valid body (expectedVersion required) so the request reaches authz.
  // GET /ideas/:id returns IdeaDetail {idea, concepts, branches} — version lives on .idea.
  const ideaRes = await request.get(`${API}/ideas/${ideaId}`, { headers });
  const ideaVersion = ((await ideaRes.json()) as { idea: { version: number } }).idea.version;
  expect(typeof ideaVersion).toBe("number");
  const outsiderPatch = await request.patch(`${API}/ideas/${ideaId}`, {
    headers: outsiderHeaders,
    data: { title: "hijacked", expectedVersion: ideaVersion },
  });
  expect(outsiderPatch.status()).toBe(404);
  const outsiderDecision = await request.post(`${API}/concepts/${conceptA!.id}/decisions`, {
    headers: outsiderHeaders,
    data: { outcome: "REJECTED", rationale: "outsider" },
  });
  expect(outsiderDecision.status()).toBe(404);
  // One error shape everywhere: { error: { code, message }, requestId, path, timestamp }.
  const outsiderBody = (await outsiderGet.json()) as {
    error?: { code?: string; message?: unknown };
    requestId?: string;
  };
  expect(typeof outsiderBody.error?.message).toBe("string");
  expect(outsiderBody.error?.code).toBeTruthy();
  expect(outsiderBody.requestId).toBeTruthy();

  // Viewer: second user added to the workspace with role "viewer".
  const viewerEmail = `ideation-g-viewer-${stamp}@example.com`;
  const viewerCookie = await signUpCookie(request, "Viewer", viewerEmail);
  const viewerHeaders = { Cookie: viewerCookie };
  const addMember = await request.post(`${API}/workspaces/${workspaceId}/members`, {
    headers,
    data: { email: viewerEmail, role: "viewer" },
  });
  expect(addMember.ok()).toBeTruthy();

  const viewerRead = await request.get(`${API}/projects/${projectId}/ideas`, {
    headers: viewerHeaders,
  });
  expect(viewerRead.status()).toBe(200);
  const viewerPatch = await request.patch(`${API}/ideas/${ideaId}`, {
    headers: viewerHeaders,
    data: { title: "viewer edit", expectedVersion: ideaVersion },
  });
  expect(viewerPatch.status()).toBe(403);
  const viewerDecision = await request.post(`${API}/concepts/${conceptA!.id}/decisions`, {
    headers: viewerHeaders,
    data: { outcome: "REJECTED", rationale: "viewer" },
  });
  expect(viewerDecision.status()).toBe(403);
  const viewerComment = await request.post(`${API}/ideas/${ideaId}/comments`, {
    headers: viewerHeaders,
    data: { body: "viewer should not post" },
  });
  expect(viewerComment.status()).toBe(403);
});

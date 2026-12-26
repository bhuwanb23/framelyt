import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.17: Living Presentations — a source change flags the
 * citing slide stale, refresh proposals arrive as before/after
 * pairs (never auto-applied), the before-image guard rejects a
 * stale apply with 409, an accepted apply rewrites only that
 * slide and restamps its references, and unrelated slides stay
 * byte-identical. Ends through the studio living panel.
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

interface Proposal {
  slideId: string;
  reason: string;
  before: Array<{ text?: string }>;
  after: Array<{ text?: string }>;
  staleReferences: Array<{
    entityId: string;
    capturedVersion?: number;
    currentVersion: number | null;
  }>;
}

test("living: stale sweep, proposals, guarded apply, panel flow", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-living-${stamp}@example.com`;
  const wsName = `PresLiving WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Living User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Living Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Living Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const requirement = await readJson(
    await request.post(`${API}/projects/${projectId}/requirements`, {
      headers,
      data: { title: "Patient can book appointments", description: "Book a slot." },
    }),
  );
  const requirementId = requirement.id as string;
  const requirementVersion = requirement.version as number;

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Living deck" },
    }),
  );
  const deckId = deck.id as string;

  const textEl = (id: string, text: string) => ({
    id,
    kind: "TEXT",
    text,
    x: 40,
    y: 40,
    width: 600,
    height: 80,
  });

  const slideA = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: {
        expectedVersion: deck.version,
        elements: [textEl("title-1", "Book appointments online")],
      },
    }),
  );
  const slideAId = slideA.id as string;

  const slideB = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: {
        expectedVersion: (
          await readJson(await request.get(`${API}/presentations/${deckId}`, { headers }))
        ).version,
        elements: [textEl("title-2", "Unrelated slide must not change")],
      },
    }),
  );
  const slideBId = slideB.id as string;

  // Ground slide A on the requirement at v1, then move the source to v2.
  await readJson(
    await request.post(`${API}/presentations/${deckId}/slides/${slideAId}/references`, {
      headers,
      data: {
        entityId: requirementId,
        entityType: "REQUIREMENT",
        expectedVersion: slideA.version as number,
      },
    }),
  );
  const slideBBefore = JSON.stringify(
    (
      await readJson(
        await request.get(`${API}/presentations/${deckId}/slides/${slideBId}`, { headers }),
      )
    ).elements,
  );

  const moved = await readJson(
    await request.patch(`${API}/requirements/${requirementId}`, {
      headers,
      data: { title: "Patient can book visits", expectedVersion: requirementVersion },
    }),
  );
  expect(moved.version).toBe(requirementVersion + 1);

  // Stale sweep flags only slide A.
  const stale = await readJson(
    await request.get(`${API}/presentations/${deckId}/stale`, { headers }),
  );
  expect(stale.staleSlideCount).toBe(1);
  const staleSlides = stale.staleSlides as Array<{
    slideId: string;
    staleReferences: Array<{
      entityId: string;
      capturedVersion?: number;
      currentVersion: number | null;
      stale: boolean;
    }>;
  }>;
  expect(staleSlides).toHaveLength(1);
  expect(staleSlides[0]?.slideId).toBe(slideAId);
  expect(staleSlides[0]?.staleReferences[0]?.capturedVersion).toBe(requirementVersion);
  expect(staleSlides[0]?.staleReferences[0]?.currentVersion).toBe(requirementVersion + 1);

  // Proposals: server-attached before-image, fake-refreshed after.
  const proposed = await readJson(
    await request.post(`${API}/presentations/${deckId}/refresh-proposals`, {
      headers,
      data: {},
    }),
  );
  const proposals = proposed.proposals as Proposal[];
  expect(proposals).toHaveLength(1);
  expect(proposals[0]?.slideId).toBe(slideAId);
  expect(proposals[0]?.before[0]?.text).toBe("Book appointments online");
  expect(proposals[0]?.after[0]?.text).toContain("(updated to v2)");

  // Before-image guard: a tampered before is rejected with 409.
  const tampered = await request.post(`${API}/presentations/${deckId}/apply-refresh`, {
    headers,
    data: {
      accepted: [
        {
          slideId: slideAId,
          elements: proposals[0]?.after,
          before: [{ ...proposals[0]?.before[0], text: "someone else edited this" }],
        },
      ],
    },
  });
  expect(tampered.status()).toBe(409);

  // Unknown slide rejected.
  const unknown = await request.post(`${API}/presentations/${deckId}/apply-refresh`, {
    headers,
    data: { accepted: [{ slideId: "no-such-slide", elements: [textEl("x-1", "hi")], before: [] }] },
  });
  expect(unknown.status()).toBe(400);

  // UI: studio living panel proposes and applies the refresh.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const panel = page.getByLabel("Living presentations");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel).toContainText("out of date", { timeout: 20_000 });

  const proposeBtn = panel.getByRole("button", { name: "Propose refreshes" });
  await expect(proposeBtn).toBeEnabled({ timeout: 20_000 });
  await proposeBtn.click();
  await expect(panel).toContainText("(updated to v2)", { timeout: 20_000 });
  await expect(panel).toContainText("Book appointments online", { timeout: 20_000 });

  await panel.getByRole("button", { name: "Apply accepted refreshes" }).click();
  await expect(panel).toContainText("Applied refresh to 1 slide(s)", { timeout: 20_000 });
  await expect(panel).toContainText("All cited sources are current.", { timeout: 20_000 });

  // Persisted state: slide A refreshed + restamped, slide B untouched.
  const afterStale = await readJson(
    await request.get(`${API}/presentations/${deckId}/stale`, { headers }),
  );
  expect(afterStale.staleSlideCount).toBe(0);

  const refs = await readJson(
    await request.get(`${API}/presentations/${deckId}/slides/${slideAId}/references`, {
      headers,
    }),
  );
  const refList = refs.references as Array<{ capturedVersion?: number; stale: boolean }>;
  expect(refList[0]?.capturedVersion).toBe(requirementVersion + 1);
  expect(refList[0]?.stale).toBe(false);

  const slideAAfter = await readJson(
    await request.get(`${API}/presentations/${deckId}/slides/${slideAId}`, { headers }),
  );
  const aElements = slideAAfter.elements as Array<{ text?: string }>;
  expect(aElements[0]?.text).toContain("(updated to v2)");

  const slideBAfter = JSON.stringify(
    (
      await readJson(
        await request.get(`${API}/presentations/${deckId}/slides/${slideBId}`, { headers }),
      )
    ).elements,
  );
  expect(slideBAfter).toBe(slideBBefore);
});

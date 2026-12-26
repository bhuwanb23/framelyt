import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.12: Product Brain evidence — attach grounded
 * references stamped at the live version, fabricated ids and type
 * mismatches rejected, stale badge after the source moves, deck
 * source index, and detach through the studio evidence panel.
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

interface ReferenceEntry {
  entityId: string;
  entityType: string;
  capturedVersion?: number;
  title: string | null;
  currentVersion: number | null;
  stale: boolean;
}

test("evidence: grounded attach, stale badge, deck index, detach", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-evidence-${stamp}@example.com`;
  const wsName = `PresEvidence WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Evidence User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Evidence Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Evidence Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const requirement = await readJson(
    await request.post(`${API}/projects/${projectId}/requirements`, {
      headers,
      data: {
        title: "Patient can book appointments",
        description: "Patients book an available slot and see a confirmation.",
      },
    }),
  );
  const requirementId = requirement.id as string;
  const requirementVersion = requirement.version as number;

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Evidence deck" },
    }),
  );
  const deckId = deck.id as string;
  const slide = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: {
        expectedVersion: deck.version,
        elements: [
          {
            id: "title-1",
            kind: "TEXT",
            text: "Evidence slide",
            x: 40,
            y: 40,
            width: 600,
            height: 80,
          },
        ],
      },
    }),
  );
  const slideId = slide.id as string;
  const slideVersion = slide.version as number;

  const refsUrl = `${API}/presentations/${deckId}/slides/${slideId}/references`;

  // Starts empty.
  const empty = await readJson(await request.get(refsUrl, { headers }));
  expect(empty.references).toEqual([]);

  // Fabricated id rejected; nothing attached.
  const fabricated = await request.post(refsUrl, {
    headers,
    data: { entityId: "no-such-entity", expectedVersion: slideVersion },
  });
  expect(fabricated.status()).toBe(400);

  // Type mismatch rejected.
  const mismatch = await request.post(refsUrl, {
    headers,
    data: { entityId: requirementId, entityType: "DECISION", expectedVersion: slideVersion },
  });
  expect(mismatch.status()).toBe(400);

  // Grounded attach stamps the live version.
  const attached = await readJson(
    await request.post(refsUrl, {
      headers,
      data: { entityId: requirementId, entityType: "REQUIREMENT", expectedVersion: slideVersion },
    }),
  );
  const attachedRefs = attached.references as ReferenceEntry[];
  expect(attachedRefs).toHaveLength(1);
  expect(attachedRefs[0]?.entityId).toBe(requirementId);
  expect(attachedRefs[0]?.capturedVersion).toBe(requirementVersion);
  expect(attachedRefs[0]?.currentVersion).toBe(requirementVersion);
  expect(attachedRefs[0]?.stale).toBe(false);
  expect(attachedRefs[0]?.title).toBe("Patient can book appointments");

  // Deck source index resolves the same citation.
  const index = await readJson(
    await request.get(`${API}/presentations/${deckId}/references`, { headers }),
  );
  const sources = index.sources as Array<{
    entityId: string;
    slideIds: string[];
    stale: boolean;
  }>;
  expect(sources).toHaveLength(1);
  expect(sources[0]?.entityId).toBe(requirementId);
  expect(sources[0]?.slideIds).toContain(slideId);
  expect(sources[0]?.stale).toBe(false);

  // Source moves → reference goes stale (captured stays, current advances).
  const updated = await readJson(
    await request.patch(`${API}/requirements/${requirementId}`, {
      headers,
      data: {
        title: "Patient can book visits",
        expectedVersion: requirementVersion,
      },
    }),
  );
  expect(updated.version).toBe(requirementVersion + 1);

  const afterMove = await readJson(await request.get(refsUrl, { headers }));
  const movedRefs = afterMove.references as ReferenceEntry[];
  expect(movedRefs[0]?.capturedVersion).toBe(requirementVersion);
  expect(movedRefs[0]?.currentVersion).toBe(requirementVersion + 1);
  expect(movedRefs[0]?.stale).toBe(true);
  expect(movedRefs[0]?.title).toBe("Patient can book visits");

  // Studio evidence panel: live title + stale badge; detach empties it.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const panel = page.getByLabel("Slide evidence");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel).toContainText("Patient can book visits");
  await expect(panel.getByTestId("evidence-stale-badge")).toBeVisible({ timeout: 20_000 });

  await panel.getByRole("button", { name: `Remove evidence ${requirementId}` }).click();
  await expect(panel).toContainText("No evidence attached to this slide yet", {
    timeout: 20_000,
  });

  const afterDetach = await readJson(await request.get(refsUrl, { headers }));
  expect(afterDetach.references).toEqual([]);
});

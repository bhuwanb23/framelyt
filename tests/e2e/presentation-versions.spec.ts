import { expect, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.18: versioning/branching/diff — v2 snapshots capture
 * deck+slides at every deck bump; named versions via PATCH
 * history; diff v2→v3 sees the added slide and the edited text;
 * restore rolls the whole slide set back; branches clone into a
 * shared group; merge-slides selectively resurrects a snapshot
 * slide; the studio history panel drives name/diff/branch.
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

const textEl = (id: string, text: string) => ({
  id,
  kind: "TEXT",
  text,
  x: 40,
  y: 40,
  width: 600,
  height: 80,
});

test("versions: named versions, diff, restore, branch, merge, panel", async ({ page, request }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-versions-${stamp}@example.com`;
  const wsName = `PresVersions WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Versions User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Versions Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Versions Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const headers = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };

  const deckVersion = async () =>
    (await readJson(await request.get(`${API}/presentations/${deckId}`, { headers })))
      .version as number;
  const slideText = async (slideId: string) => {
    const slide = await readJson(await request.get(`${API}/slides/${slideId}`, { headers }));
    const elements = slide.elements as Array<{ text?: string }>;
    return elements[0]?.text ?? "";
  };
  const slideIds = async (id: string) => {
    const list = (await readJson(
      await request.get(`${API}/presentations/${id}/slides`, { headers }),
    )) as unknown as Array<{ id: string }>;
    return list.map((s) => s.id);
  };

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers,
      data: { title: "Versions deck" },
    }),
  );
  const deckId = deck.id as string;

  const slideA = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: { expectedVersion: deck.version, elements: [textEl("t-1", "Alpha")] },
    }),
  );
  const slideAId = slideA.id as string;
  // Deck is now v2 (revision v2 snapshot holds "Alpha").

  // Edit slide A (no deck revision), then add slide B (deck v3 captures both).
  await readJson(
    await request.patch(`${API}/slides/${slideAId}`, {
      headers,
      data: {
        expectedVersion: slideA.version,
        elements: [textEl("t-1", "Alpha edited")],
      },
    }),
  );
  const slideB = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers,
      data: { expectedVersion: await deckVersion(), elements: [textEl("t-2", "Beta")] },
    }),
  );
  const slideBId = slideB.id as string;
  expect(await deckVersion()).toBe(3);

  // Named versions.
  const named = await readJson(
    await request.patch(`${API}/presentations/${deckId}/history/2`, {
      headers,
      data: { label: "Alpha only" },
    }),
  );
  expect(named.label).toBe("Alpha only");
  const history = (await readJson(
    await request.get(`${API}/presentations/${deckId}/history`, { headers }),
  )) as unknown as Array<{ version: number; label?: string | null }>;
  expect(history.map((h) => h.version)).toEqual([1, 2, 3]);
  expect(history.find((h) => h.version === 2)?.label).toBe("Alpha only");

  const nameMissing = await request.patch(`${API}/presentations/${deckId}/history/99`, {
    headers,
    data: { label: "nope" },
  });
  expect(nameMissing.status()).toBe(404);

  // Diff v2 -> v3: slide B added, slide A text changed.
  const diff = await readJson(
    await request.get(`${API}/presentations/${deckId}/diff?fromVersion=2&toVersion=3`, {
      headers,
    }),
  );
  expect(diff.incomplete).toBe(false);
  expect(diff.addedSlideIds).toEqual([slideBId]);
  expect(diff.removedSlideIds).toEqual([]);
  const changed = diff.changedSlides as Array<{ slideId: string; changedElementIds: string[] }>;
  expect(changed).toHaveLength(1);
  expect(changed[0]?.slideId).toBe(slideAId);
  expect(changed[0]?.changedElementIds).toEqual(["t-1"]);

  // UI first (only the root deck exists, so the studio selects it):
  // history panel shows the label, diffs v2->v3, creates a branch.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });

  const panel = page.getByLabel("Presentation history");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel).toContainText("Alpha only", { timeout: 20_000 });

  await panel.getByLabel("Diff from version").selectOption("2");
  await panel.getByLabel("Diff to version").selectOption("3");
  await panel.getByRole("button", { name: "Compare versions" }).click();
  await expect(panel).toContainText("Slides added: 1", { timeout: 20_000 });

  await fillSettled(panel.getByLabel("New branch name"), "UI branch");
  await panel.getByRole("button", { name: "Create branch" }).click();
  await expect(panel).toContainText("UI branch", { timeout: 20_000 });

  // Restore guard + restore to v2: slide B disappears, text reverts.
  const badRestore = await request.post(`${API}/presentations/${deckId}/restore`, {
    headers,
    data: { version: 2, expectedVersion: 99 },
  });
  expect(badRestore.status()).toBe(409);

  const restored = await readJson(
    await request.post(`${API}/presentations/${deckId}/restore`, {
      headers,
      data: { version: 2, expectedVersion: await deckVersion() },
    }),
  );
  expect(restored.version).toBe(4);
  expect(await slideIds(deckId)).toEqual([slideAId]);
  expect(await slideText(slideAId)).toBe("Alpha");

  // Selective merge: resurrect slide B from v3.
  const unknownMerge = await request.post(`${API}/presentations/${deckId}/merge-slides`, {
    headers,
    data: { fromVersion: 3, expectedVersion: await deckVersion(), slideIds: ["no-such-slide"] },
  });
  expect(unknownMerge.status()).toBe(400);

  await readJson(
    await request.post(`${API}/presentations/${deckId}/merge-slides`, {
      headers,
      data: { fromVersion: 3, expectedVersion: await deckVersion(), slideIds: [slideBId] },
    }),
  );
  expect(await slideIds(deckId)).toEqual([slideAId, slideBId]);
  expect(await slideText(slideBId)).toBe("Beta");

  // Clone-based branch shares the group root.
  const branch = await readJson(
    await request.post(`${API}/presentations/${deckId}/branches`, {
      headers,
      data: { name: "Alt cut" },
    }),
  );
  const branchId = branch.id as string;
  expect(branchId).toBeTruthy();
  expect(branchId).not.toBe(deckId);
  expect(branch.branchGroupId).toBe(deckId);
  expect(branch.branchOfId).toBe(deckId);
  expect(branch.branchName).toBe("Alt cut");
  expect(await slideIds(branchId)).toHaveLength(2);
  expect(await slideText((await slideIds(branchId))[0] ?? "")).toBe("Alpha");

  const group = (await readJson(
    await request.get(`${API}/presentations/${deckId}/branches`, { headers }),
  )) as unknown as Array<{ id: string; branchName?: string | null }>;
  // Root + the UI-created branch + the API branch share the group.
  expect(group.map((d) => d.id)).toContain(deckId);
  expect(group.map((d) => d.id)).toContain(branchId);
  expect(group.map((d) => d.branchName).sort()).toEqual([null, "Alt cut", "UI branch"].sort());
});

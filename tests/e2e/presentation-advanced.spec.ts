import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.22: advanced editor UX — snap-to-grid drags,
 * keyboard nudges/duplicates/deletes, element-op undo,
 * grouping + layer reorder, slide search, HTML5 DnD reorder,
 * focus mode, AI command palette, ops feed, split source preview.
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
type Json = Record<string, unknown>;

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

async function readJson(res: {
  ok(): boolean;
  status(): number;
  json(): Promise<unknown>;
}): Promise<Json> {
  const body = (await res.json()) as Json;
  expect(res.ok(), JSON.stringify(body)).toBeTruthy();
  return body;
}

function pmDoc(headingsAndParas: Array<{ heading?: string; text: string }>): string {
  const content = headingsAndParas.flatMap((item, i) => {
    const nodes: unknown[] = [];
    if (item.heading) {
      nodes.push({
        type: "heading",
        attrs: { level: 1, id: `h-${i}` },
        content: [{ type: "text", text: item.heading }],
      });
    }
    nodes.push({
      type: "paragraph",
      attrs: { id: `p-${i}` },
      content: [{ type: "text", text: item.text }],
    });
    return nodes;
  });
  return JSON.stringify({ type: "doc", content });
}

interface El {
  id: string;
  kind: string;
  x: number;
  y: number;
  groupId?: string;
  text?: string;
}

test("advanced UX: snap, shortcuts, grouping, layers, search, DnD, focus, palette, ops, source", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-adv-${stamp}@example.com`;
  const wsName = `PresAdv WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Advanced User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Advanced Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Advanced Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  void (await signupViaApi("Adv Outsider", `pres-adv-out-${stamp}@example.com`));

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers: owner,
      data: { title: "Advanced Deck" },
    }),
  );
  const deckId = deck.id as string;
  const slide1 = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers: owner,
      data: {
        expectedVersion: deck.version,
        elements: [
          {
            id: "t-1",
            kind: "TEXT",
            text: "Alpha heading",
            x: 100,
            y: 100,
            width: 400,
            height: 60,
          },
          { id: "t-2", kind: "TEXT", text: "Beta body", x: 100, y: 220, width: 400, height: 60 },
          { id: "s-1", kind: "SHAPE", shape: "RECT", x: 620, y: 100, width: 200, height: 120 },
        ],
      },
    }),
  );
  const slide1Id = slide1.id as string;
  const fresh = await readJson(
    await request.get(`${API}/presentations/${deckId}`, { headers: owner }),
  );
  const slide2 = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers: owner,
      data: {
        expectedVersion: fresh.version,
        elements: [
          {
            id: "t-3",
            kind: "TEXT",
            text: "Gamma closer unique",
            x: 60,
            y: 60,
            width: 900,
            height: 100,
          },
        ],
      },
    }),
  );
  const slide2Id = slide2.id as string;

  const getElements = async (): Promise<El[]> => {
    const res = await request.get(`${API}/slides/${slide1Id}`, { headers: owner });
    const body = JSON.parse(await res.text()) as { elements: El[] };
    return body.elements;
  };
  const findEl = (els: El[], id: string) => els.find((e) => e.id === id);

  // Shortcuts are dropped while a save is in flight (stale-version
  // guard), so press, wait for the server-side effect, retry.
  const pressUntil = async (key: string, check: () => Promise<boolean>): Promise<void> => {
    for (let attempt = 0; attempt < 12; attempt++) {
      await page.keyboard.press(key);
      await page.waitForTimeout(900);
      if (await check().catch(() => false)) return;
    }
    throw new Error(`keyboard press ${key} never took effect`);
  };

  // UI: open the studio (newest deck auto-selected).
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  const stage = page.getByLabel("Slide editor");
  await expect(stage).toBeVisible({ timeout: 20_000 });
  await expect(stage.locator('[data-element-id="t-1"]')).toBeVisible({ timeout: 20_000 });

  // 1) Drag t-1: persisted position snaps to the 8px grid.
  const box = await stage.locator('[data-element-id="t-1"]').boundingBox();
  expect(box).toBeTruthy();
  const cx = (box?.x ?? 0) + (box?.width ?? 0) / 2;
  const cy = (box?.y ?? 0) + (box?.height ?? 0) / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 55, cy + 9, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => (findEl(await getElements(), "t-1")?.x ?? -1) % 8, { timeout: 20_000 })
    .toBe(0);
  const afterDrag = findEl(await getElements(), "t-1");
  expect(afterDrag && afterDrag.x > 150).toBeTruthy();
  const snappedX = afterDrag?.x ?? 0;

  // 2) Keyboard nudges: +1, then Shift = +10.
  await stage.locator('[data-element-id="t-1"]').click();
  await pressUntil(
    "ArrowRight",
    async () => findEl(await getElements(), "t-1")?.x === snappedX + 1,
  );
  await pressUntil(
    "Shift+ArrowRight",
    async () => (findEl(await getElements(), "t-1")?.x ?? -1) >= snappedX + 11,
  );

  // 3) Group t-2 + s-1 from the layer panel.
  const layers = page.getByLabel("Slide layers");
  await expect(layers).toBeVisible({ timeout: 20_000 });
  await layers.getByLabel(/Group select Text "Beta body"/).check();
  await layers.getByLabel("Group select SHAPE", { exact: true }).check();
  await layers.getByRole("button", { name: /Group checked/ }).click();
  await expect
    .poll(
      async () => {
        const els = await getElements();
        const a = findEl(els, "t-2");
        const b = findEl(els, "s-1");
        return Boolean(a?.groupId) && a?.groupId === b?.groupId;
      },
      { timeout: 20_000 },
    )
    .toBe(true);

  // 4) Group nudge: ArrowDown on t-2 moves s-1 too.
  const betaYBefore = findEl(await getElements(), "s-1")?.y ?? -1;
  await layers
    .locator("li")
    .filter({ hasText: 'Text "Beta body"' })
    .getByRole("button", { name: /Beta body/ })
    .first()
    .click();
  await pressUntil(
    "ArrowDown",
    async () => findEl(await getElements(), "s-1")?.y === betaYBefore + 1,
  );

  // 5) Layer reorder: bring t-1 forward (array order changes).
  const orderBefore = (await getElements()).map((e) => e.id);
  await layers.getByRole("button", { name: /Bring layer forward Text "Alpha heading"/ }).click();
  await expect
    .poll(async () => (await getElements()).map((e) => e.id).join(","), { timeout: 20_000 })
    .not.toBe(orderBefore.join(","));

  // 6) Delete key removes the whole group.
  await layers
    .locator("li")
    .filter({ hasText: 'Text "Beta body"' })
    .getByRole("button", { name: /Beta body/ })
    .first()
    .click();
  await pressUntil("Delete", async () => {
    const els = await getElements();
    return findEl(els, "t-2") === undefined && findEl(els, "s-1") === undefined;
  });

  // 7) Ctrl+Z undoes the delete.
  await pressUntil("Control+z", async () => {
    const els = await getElements();
    return findEl(els, "t-2") !== undefined && findEl(els, "s-1") !== undefined;
  });

  // 8) Ctrl+D duplicates the selected element.
  const countBeforeDup = (await getElements()).length;
  await pressUntil("Control+d", async () => (await getElements()).length >= countBeforeDup + 1);

  // 9) Slide search filters the navigator by element text.
  const navigator = page.getByLabel("Slide navigator");
  await fillSettled(navigator.getByLabel("Search slides"), "Gamma");
  await expect(navigator.getByText(/1 of 2 slides match/)).toBeVisible({ timeout: 20_000 });
  await expect(navigator.getByRole("button", { name: "Slide 1", exact: true })).toBeHidden();
  await expect(navigator.getByRole("button", { name: "Slide 2", exact: true })).toBeVisible();
  await fillSettled(navigator.getByLabel("Search slides"), "");

  // 10) HTML5 DnD reorder: slide 2 onto slide 1.
  await page.evaluate(() => {
    const card = (label: string) =>
      document.querySelector(`button[aria-label="${label}"]`)?.closest('[draggable="true"]');
    const from = card("Slide 2");
    const to = card("Slide 1");
    if (!from || !to) throw new Error("slide cards not found");
    const dt = new DataTransfer();
    from.dispatchEvent(
      new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt }),
    );
    to.dispatchEvent(
      new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }),
    );
    to.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await expect
    .poll(
      async () => {
        const res = await request.get(`${API}/presentations/${deckId}`, { headers: owner });
        const body = JSON.parse(await res.text()) as { slideIds: string[] };
        return body.slideIds[0] ?? "";
      },
      { timeout: 20_000 },
    )
    .toBe(slide2Id);

  // 11) Focus mode hides navigator + inspector.
  await page.getByRole("button", { name: "Toggle focus mode" }).click();
  await expect(page.getByLabel("Slide navigator")).toBeHidden({ timeout: 20_000 });
  await expect(page.getByLabel("Presentation inspector")).toBeHidden();
  await page.getByRole("button", { name: "Toggle focus mode" }).click();
  await expect(page.getByLabel("Slide navigator")).toBeVisible({ timeout: 20_000 });

  // 12) AI command palette applies an edit to the selected slide.
  await page.getByRole("button", { name: "Open AI command palette" }).click();
  const palette = page.getByRole("dialog", { name: "AI command palette" });
  await expect(palette).toBeVisible({ timeout: 20_000 });
  await fillSettled(palette.getByLabel("Command instruction"), "Make the heading text larger");
  await palette.getByRole("button", { name: "Run AI command" }).click();
  await expect(palette).toBeHidden({ timeout: 30_000 });

  // 13) Ops feed shows the audit trail.
  const ops = page.getByLabel("Agent operations");
  await expect(ops).toBeVisible({ timeout: 20_000 });
  await expect(ops).toContainText("presentation.created", { timeout: 20_000 });

  // 14) Split source preview for a converted deck.
  const prd = await readJson(
    await request.post(`${API}/projects/${projectId}/documents`, {
      headers: owner,
      data: {
        documentType: "PRD",
        title: "Velocity PRD",
        content: pmDoc([
          { heading: "Velocity problem", text: "Teams ship slowly without focus." },
          { heading: "Velocity proposal", text: "Shorten feedback loops." },
        ]),
      },
    }),
  );
  await readJson(
    await request.post(`${API}/projects/${projectId}/presentations/from-document`, {
      headers: owner,
      data: { documentId: prd.id },
    }),
  );
  await page.reload();
  await expect(page.getByLabel("Toggle source preview")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Toggle source preview" }).click();
  const preview = page.getByLabel("Source document preview");
  await expect(preview).toBeVisible({ timeout: 20_000 });
  await expect(preview).toContainText("Velocity problem", { timeout: 20_000 });
  await expect(preview).toContainText("Velocity PRD");
});

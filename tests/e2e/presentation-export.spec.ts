import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, request as pwRequest, test, type Page } from "@playwright/test";

/**
 * Stage 3.13.20: full export stack — PPTX/PDF/PNG/SVG/JSON jobs
 * with idempotency per deck+version+format, authorized download,
 * outsider denial, and the studio export panel. PPTX fidelity is
 * checked by unzipping the artifact (slide text, table cell,
 * speaker notes part).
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

interface ExportJob {
  id: string;
  format: string;
  status: string;
  deckVersion: number;
  fileName?: string | null;
  sizeBytes?: number | null;
  error?: string | null;
}

const textEl = (id: string, text: string, extra: Json = {}) => ({
  id,
  kind: "TEXT",
  text,
  x: 60,
  y: 60,
  width: 900,
  height: 100,
  ...extra,
});

test("export: all formats render, idempotent, authorized download, panel", async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const email = `pres-export-${stamp}@example.com`;
  const wsName = `PresExport WS ${stamp}`;

  await page.goto("/login");
  await page.getByRole("button", { name: /create an account/i }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/name/i), "Export User");
  await fillSettled(page.getByLabel(/email/i), email);
  await fillSettled(page.getByLabel(/password/i), "TestPass123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/workspace/, { timeout: 30_000 });

  await fillSettled(page.getByLabel(/new workspace name/i), wsName);
  await page.getByRole("button", { name: /create workspace/i }).click({ timeout: 20_000 });
  await page.getByRole("link", { name: new RegExp(wsName, "i") }).click({ timeout: 20_000 });
  await fillSettled(page.getByLabel(/new project name/i), "Export Project");
  await page.getByRole("button", { name: /create project/i }).click({ timeout: 20_000 });
  await expect(page.getByText("Export Project").first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /open ide/i }).click({ timeout: 20_000 });
  await expect(page.getByLabel(/ide shell/i)).toBeVisible({ timeout: 30_000 });
  const projectId = /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
  expect(projectId).toBeTruthy();

  const cookies = await page.context().cookies("http://localhost:4000");
  const owner: Hdrs = { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  const outsider = await signupViaApi("Export Outsider", `pres-export-out-${stamp}@example.com`);

  const deck = await readJson(
    await request.post(`${API}/projects/${projectId}/presentations`, {
      headers: owner,
      data: { title: "Export Deck" },
    }),
  );
  const deckId = deck.id as string;

  const slide1 = await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers: owner,
      data: {
        expectedVersion: deck.version,
        speakerNotes: "Remember to pause before the chart.",
        elements: [
          textEl("t-1", "Export <Deck> & Co", { fontSize: 44, fontWeight: "bold" }),
          {
            id: "c-1",
            kind: "CHART",
            chartType: "BAR",
            title: "Bookings",
            x: 60,
            y: 200,
            width: 560,
            height: 320,
            data: { labels: ["Q1", "Q2"], values: [12, 30] },
          },
          {
            id: "tb-1",
            kind: "TABLE",
            headers: ["Region"],
            rows: [["North"]],
            x: 660,
            y: 200,
            width: 540,
            height: 160,
          },
        ],
      },
    }),
  );
  await readJson(
    await request.post(`${API}/presentations/${deckId}/slides`, {
      headers: owner,
      data: {
        expectedVersion: slide1.version ? await deckVersionOf(request, owner, deckId) : 0,
        elements: [textEl("t-2", "Second slide closing")],
      },
    }),
  );
  const deckNow = await readJson(
    await request.get(`${API}/presentations/${deckId}`, { headers: owner }),
  );
  const deckVersionNow = deckNow.version as number;

  const runExport = async (format: string): Promise<ExportJob> => {
    const created = (await readJson(
      await request.post(`${API}/presentations/${deckId}/exports`, {
        headers: owner,
        data: { format },
      }),
    )) as unknown as ExportJob;
    expect(created.format).toBe(format);
    expect(created.deckVersion).toBe(deckVersionNow);
    const deadline = Date.now() + 90_000;
    let current = created;
    while (current.status === "QUEUED" && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
      current = (await readJson(
        await request.get(`${API}/presentations/${deckId}/exports/${created.id}`, {
          headers: owner,
        }),
      )) as unknown as ExportJob;
    }
    expect(current.status, current.error ?? "export should complete").toBe("COMPLETED");
    expect(current.sizeBytes ?? 0).toBeGreaterThan(0);
    return current;
  };

  const download = async (jobId: string, hdrs: Hdrs) =>
    request.get(`${API}/presentations/${deckId}/exports/${jobId}/download`, { headers: hdrs });

  // PPTX: real OOXML with slide text, table cell, speaker notes.
  const pptxJob = await runExport("PPTX");
  const pptxRes = await download(pptxJob.id, owner);
  expect(pptxRes.ok()).toBeTruthy();
  expect(pptxRes.headers()["content-disposition"] ?? "").toContain(".pptx");
  const pptxBytes = Buffer.from(await pptxRes.body());
  expect(pptxBytes.subarray(0, 2).toString()).toBe("PK");
  const workDir = mkdtempSync(join(tmpdir(), "pres-export-"));
  writeFileSync(join(workDir, "deck.zip"), pptxBytes);
  execFileSync("powershell", [
    "-NoProfile",
    "-Command",
    `Expand-Archive -Path '${join(workDir, "deck.zip")}' -DestinationPath '${join(workDir, "out")}' -Force`,
  ]);
  const slideXml = readFileSync(join(workDir, "out", "ppt", "slides", "slide1.xml"), "utf8");
  expect(slideXml).toContain("Export");
  expect(slideXml).toContain("North");
  const notesXml = readFileSync(
    join(workDir, "out", "ppt", "notesSlides", "notesSlide1.xml"),
    "utf8",
  );
  expect(notesXml).toContain("Remember to pause");

  // Idempotency: same deck+version+format returns the same job.
  const again = (await readJson(
    await request.post(`${API}/presentations/${deckId}/exports`, {
      headers: owner,
      data: { format: "PPTX" },
    }),
  )) as unknown as ExportJob;
  expect(again.id).toBe(pptxJob.id);
  expect(again.status).toBe("COMPLETED");

  // PDF: header + two pages.
  const pdfJob = await runExport("PDF");
  const pdfBytes = Buffer.from(await (await download(pdfJob.id, owner)).body());
  expect(pdfBytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdfBytes.toString("latin1")).toContain("/Count 2");

  // SVG: escaped text survives; stacked deck.
  const svgJob = await runExport("SVG");
  const svgText = (await (await download(svgJob.id, owner)).body()).toString("utf8");
  expect(svgText).toContain("<svg");
  expect(svgText).toContain("Export &lt;Deck&gt; &amp; Co");
  expect(svgText).toContain("Second slide closing");

  // JSON: v2 snapshot envelope.
  const jsonJob = await runExport("JSON");
  const jsonBody = JSON.parse(
    (await (await download(jsonJob.id, owner)).body()).toString("utf8"),
  ) as { format: string; snapshot: { v: number; version: number; slides: unknown[] } };
  expect(jsonBody.format).toBe("JSON");
  expect(jsonBody.snapshot.v).toBe(2);
  expect(jsonBody.snapshot.version).toBe(deckVersionNow);
  expect(jsonBody.snapshot.slides).toHaveLength(2);

  // PNG: Chromium screenshot signature.
  const pngJob = await runExport("PNG");
  const pngBytes = Buffer.from(await (await download(pngJob.id, owner)).body());
  expect(pngBytes.subarray(1, 4).toString()).toBe("PNG");

  // Validation + authorization.
  const badFormat = await request.post(`${API}/presentations/${deckId}/exports`, {
    headers: owner,
    data: { format: "GIF" },
  });
  expect(badFormat.status()).toBe(400);
  const outsiderCreate = await request.post(`${API}/presentations/${deckId}/exports`, {
    headers: outsider,
    data: { format: "PDF" },
  });
  expect([403, 404]).toContain(outsiderCreate.status());
  const outsiderDownload = await download(pptxJob.id, outsider);
  expect([403, 404]).toContain(outsiderDownload.status());

  // UI: export panel renders a PDF job to completion.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Presentations", exact: true })
    .click();
  await expect(page.getByLabel("Presentation studio")).toBeVisible({ timeout: 20_000 });
  const panel = page.getByLabel("Export presentation");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await panel.getByLabel("Export format").selectOption("PDF");
  await panel.getByRole("button", { name: "Export deck" }).click();
  await expect(panel).toContainText("PDF export: COMPLETED", { timeout: 60_000 });
  await expect(panel.getByRole("button", { name: "Download export" })).toBeEnabled({
    timeout: 20_000,
  });
});

async function deckVersionOf(
  request: { get(url: string, opts: { headers: Hdrs }): Promise<{ json(): Promise<unknown> }> },
  headers: Hdrs,
  deckId: string,
): Promise<number> {
  const body = (await (
    await request.get(`${API}/presentations/${deckId}`, { headers })
  ).json()) as { version: number };
  return body.version;
}

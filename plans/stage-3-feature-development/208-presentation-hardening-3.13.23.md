# 208 — Wave 3.13.23: Security, Performance & Reliability

Status: COMPLETE 2026-12-26. Blueprint §27 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.23.

## MCP evidence (this wave)

- Serena (`user-serena`): route/assert inventory via targeted
  search; diagnostics clean `{}` on presentations service and
  export service.
- Headroom: stats checked at wave boundary — 0 compressions /
  0 saved (small payloads; proxy-unreachable warning cosmetic).
- RTK: `rtk vitest run` collapsed (shared PASS 74, API PASS 31);
  detached logs `brag-output/work/w23-*.log`.

## §1 Verdict

Hardening landed on all four fronts. The authz audit confirms
the centralized pattern holds across all 49 guarded routes
(viewer-level read vs member-level write in each service's
loadDeck/loadSlide helper) — now proven by an outsider battery
(14 reads + 4 writes denied) and a viewer battery (5 reads 200,
13 writes 403) in a dedicated E2E. IMAGE elements accept only
http(s) URLs or image data URIs (shared `isAllowedImageSrc`
refine; javascript:/data:text/html/ftp:/protocol-relative all
400). Deck/slide payload writes are byte-capped at the two
service choke points (256KB deck / 512KB slide, 413 beyond).
Export artifacts get a retention sweep (default 7 days via
`PRESENTATION_EXPORT_RETENTION_DAYS`, lazy at create, swept
files 404 on download) and the export panel surfaces a Retry
button on FAILED jobs (re-POST resets the same idempotent row).
Speaker notes autosave with a 1s debounce that can never revert
in-progress typing (focus-guarded sync + blur flush, ref-based
latest-draft reads). Benchmarks on seeded 5/20/50/100-slide
decks land orders of magnitude under blueprint targets.

## §2 Design

- Authz: no code change — audit + proof. One near-miss was a
  spec bug (narrative-outline `{}` fails the controller Zod
  pipe on required `goal` before the service's member assert;
  with a valid body the viewer correctly gets 403).
- Shared: `isAllowedImageSrc` + refine on IMAGE `src`.
- API: `assertPayloadWithinCap` in `bumpDeck`/`saveSlidePayload`
  (+ addSlide create site); `sweepExportArtifacts`/`maybeSweep`
  in the export service; download ENOENT → 404.
- Web: export panel Retry button; notes autosave (refs for
  draft/slides, `autosaving`/`lastAutosaveAt` indicators,
  Save-button mousedown preventDefault so manual save doesn't
  double-fire with blur-flush).

## §3 Gates

| Gate               | Result                                                                                                                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared units       | 74/74 pass (IMAGE allowlist fixtures)                                                                                                                                                                                                                              |
| API scoped units   | 31/31 pass                                                                                                                                                                                                                                                         |
| Typecheck          | 21/21 turbo tasks pass                                                                                                                                                                                                                                             |
| Serena diagnostics | `{}` on touched API files                                                                                                                                                                                                                                          |
| E2E security       | pass: outsider denied everywhere, viewer read-only enforced (403s), bad IMAGE srcs 400 / https 2xx, 150-element oversized slide 413, retention sweep deletes backdated artifact + download 404, notes autosave persists without Save click + "Autosaved" indicator |
| E2E performance    | pass with timings: seed 175 slides 6.7s; GET deck100 6ms, slides list 8ms, single slide 6ms (targets 2s/2s/1s); PATCH save 21ms (<1s); diff v1..v30 7ms (<1s); PPTX 20-chart-heavy 157ms, PDF 57ms (<15s); JSON 100-slide 144ms; PNG 5-slide 929ms                 |
| Regression         | presentation-notes + presentation-export pass                                                                                                                                                                                                                      |

## §4 Deferrals

- Payload caps cover the core presentations service write paths
  (deck/slide/element CRUD); AI generation/refresh/restore
  write server-validated shapes and are not byte-capped.
- Retention sweep is lazy (on export create) rather than a
  cron job; rows are kept indefinitely, only files swept.
- No per-route rate limiting (platform concern, unchanged).

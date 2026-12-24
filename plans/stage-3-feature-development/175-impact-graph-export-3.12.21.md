# 175 — Graph Export & Sharing (Stage 3.12.21)

Follows doc 174. Spec source: `docs/plans/stage_3.12.md` section 26.

## Design (client-side only, per locked decision)

- New pure module `apps/web/src/components/ide/graph/graph-export.ts`:
  - `buildExportJson(projection, meta)` — `{ format, version, exportedAt, graphVersion, freshness, centerId, legend, sourceReferences[{entityId,kind,title,evidenceCount}], nodes, edges }` (DTO passthrough for nodes/edges).
  - `buildExportCsv(projection)` — CSV relationship report, one row per edge with resolved source/target titles+kinds, provenance, verification, source evidence count; RFC-style quoting.
  - `buildExportSvg(flowNodes, flowEdges, meta)` — standalone SVG from laid-out React Flow positions: node rects (220×64, kind accent bar, title/kind/status/evidence), labeled edges (red = STALE, dashed = INFERRED, arrow markers), kind legend, header line, and an XML metadata comment (`exportedAt`, `graphVersion`, `centerId`, node/edge counts). All text XML-escaped.
- Browser helpers (not unit-covered): `downloadTextFile`, `downloadSvgAsPng` (rasterizes our own SVG at 2× via canvas — no new dependency), `printSvgAsPdf` (print window → browser Save-as-PDF; the honest client-side PDF path).
- Explorer header gains a `graph-export` button group (JSON/CSV/SVG/PNG/PDF, disabled on empty projections). Export set = the currently loaded projection (whole project, or the centered neighborhood after focus/deep-link, or a scenario/history projection in those modes) — i.e. exactly the authorized set the API already returned; no extra fetch, so nothing unauthorized or hidden can leak. Graph version = loaded freshness version (`loadedVersionRef` ?? server freshness version).

## Verification

- Unit (`graph-contracts.test.ts`, 69 tests): JSON payload node/edge id sets equal the fixture exactly, legend sorted by kind, sourceReferences exact, metadata passthrough; CSV header + 2 rows with comma-title quoting and resolved titles; SVG contains escaped title (`&lt;`), edge labels, legend, metadata comment counts; empty projection serializes validly. Green.
- E2E (`impact-graph.spec.ts` export tail): JSON download parses to the 4 seeded nodes (incl. requirement+decision ids) and 4 edges (3 seeded + 1 applied by the 3.12.16 tail) with REQUIREMENT legend; CSV download has header + 4 rows incl. `SUPPORTED_BY` and the requirement id; SVG download contains a node title, "Legend", and the metadata comment; PNG download produces a non-empty file. Green solo (29.1s).
- Outsider angle: export performs no network call — it serializes the already-authorized projection in memory; an outsider never loads a projection (404 at the API, covered by journeys 3.12.9/3.12.19), so there is nothing to export. PDF goes through the browser print pipeline and is not E2E-driven.

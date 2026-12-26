# 198 — Wave 3.13.13: Document-to-Presentation Conversion

Status: COMPLETE 2026-12-26. Blueprint §17 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.13.

## MCP evidence (this wave)

- Serena (`user-serena`): diagnostics clean `{}` on conversion
  service, workspace, ai-core index.
- Headroom: not needed (small structured payloads).
- RTK: `rtk vitest run` collapsed output (shared PASS 48, API
  PASS 22); detached logs `brag-output/work/req3132-w13*.log`.

## §1 Verdict

A Document Studio PRD now converts into a DRAFT presentation deck
plus a reviewable narrative outline built from the document's own
headings and text. Conversion is grounded (entity citations are
empty by construction and any invented citation is rejected
wholesale), provenance is stamped on the deck, and nothing is
published without the studio's existing accept step.

## §2 Design

- Shared `presentations/conversion.ts`: strict
  `convertDocumentInputSchema` {documentId, audience?, slideCount?,
  tone?}, `convertDocumentResultSchema` {deck, outline}, and pure
  ProseMirror helpers `extractProseMirrorText` /
  `extractDocumentHeadings` (tolerant of malformed content).
  Additive `sourceDocumentId` on the deck payload schema.
- API `PresentationsConversionService`: scoped document load
  (Document → Artifact → latest ArtifactRevision; cross-project
  → 404; empty content → 400), conversion prompt (delimited
  DOCUMENT block, meta anchors, marker
  `PRESENTATION_DOCUMENT_OUTLINE_JSON_REQUEST` LAST), bounded-
  repair `runStructured`, grounding validator against the empty
  known-id set, deck creation via `PresentationsService`, then a
  version-checked provenance stamp. Route
  `POST /projects/:id/presentations/from-document`.
- ai-core fake: slide titles cycle document headings;
  `FABRICATE_EVIDENCE` in the document forces a citation for
  rejection tests.
- Web: Conversion document picker (existing `listDocuments`) +
  Convert button in the studio create flow; the resulting outline
  feeds the existing outline panel via a new optional
  `externalOutline` prop (review/edit/accept unchanged).

## §3 Gates

| Gate                                                                 | Result                                                                                                                                 |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts`                                 | PASS 48/48 (3 conversion fixtures: ProseMirror extraction, malformed tolerance, strict input)                                          |
| API units (`src/presentations`)                                      | PASS 22/22 (4 conversion-prompt tests: marker-last, delimited body, meta anchors, empty-evidence rule)                                 |
| Typecheck (turbo)                                                    | 21/21                                                                                                                                  |
| E2E `presentation-document.spec.ts`                                  | PASS (PRD converts: headings become slide titles, no citations; bait document 400; UI convert → outline panel → accept creates slides) |
| E2E `presentation-narrative.spec.ts` + `presentation-studio.spec.ts` | PASS (regression after panel prop addition)                                                                                            |
| Serena diagnostics (service, workspace, ai-core)                     | Clean `{}`                                                                                                                             |

## §4 Deferrals

- Cross-studio sources beyond documents: Wave 14 (3.13.14).
- One-shot publish (convert → slides without outline review):
  deliberately not offered; outline review is the safety gate.

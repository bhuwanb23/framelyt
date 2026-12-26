# 206 — Wave 3.13.21: Presentation Mode & Sharing

Status: COMPLETE 2026-12-26. Blueprint §25 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.21.

## MCP evidence (this wave)

- Serena (`user-serena`): visuals-service overview before the
  `resolveVisualsForSlide` extraction; diagnostics clean `{}`
  on sharing service, visuals service, mode overlay, public page.
- Headroom: stats checked at wave boundary — 0 compressions /
  0 saved (payloads stayed small); proxy-unreachable warning is
  cosmetic under stdio, as recorded.
- RTK: `rtk vitest run` collapsed (shared PASS 69, API PASS 31);
  detached logs `brag-output/work/w21-*.log`.

## §1 Verdict

Presenter mode and token sharing both work end to end. Share
links are opaque random tokens stored only as SHA-256 hashes,
with optional expiry and instant revoke; the public bundle
endpoint needs no auth and returns deck + slides + resolved
visuals — speaker notes are deliberately excluded from the
public schema. The fullscreen overlay supports keyboard
navigation, elapsed timer, slide overview grid, per-slide
notes toggle, and lazy backfill of slides/visuals not yet
loaded by the studio. The public page renders the shared deck
read-only and degrades to a single "unavailable" state for
missing, expired, or revoked tokens (uniform 404, no oracle).

## §2 Design

- Shared `presentations/sharing.ts`: create input
  (`expiresInDays` 0..3650), created DTO (plaintext token
  returned once), status DTO (ACTIVE/EXPIRED/REVOKED derived),
  strict public slide/bundle schemas (notes key rejected).
- Prisma `PresentationShare` mirrors `RoadmapShare`; migration
  `20261226160000_stage31321_presentation_shares` deployed.
- `PresentationsVisualsService.resolveVisualsForSlide`
  extracted as a public method so the sharing service reuses
  identical visual resolution (ROADMAP/METRIC/PRODUCT_REFERENCE).
- `PresentationsSharingService`: member-gated create/list/
  revoke with `presentation.share.created` / `.revoked` audit;
  public bundle lookup by token hash with uniform
  NotFoundException for missing/revoked/expired/deleted.
- `PresentationsPublicController` (unguarded):
  `GET /shared-presentations/:token`.
- Web: `share-panel.tsx` (aria "Presentation sharing"), mode
  overlay `presentation-mode.tsx` (aria dialog "Presentation
  mode") mounted from the presenter panel, public page at
  `app/shared/presentations/[token]/page.tsx`.

## §3 Gates

| Gate               | Result                                                                                                                                                                                                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units       | 69/69 pass (strict sharing fixtures incl. notes rejection)                                                                                                                                                                                                                                          |
| API scoped units   | 31/31 pass (`rtk vitest run src/presentations`)                                                                                                                                                                                                                                                     |
| Typecheck          | 21/21 turbo tasks pass                                                                                                                                                                                                                                                                              |
| Serena diagnostics | `{}` on all touched files                                                                                                                                                                                                                                                                           |
| E2E                | `presentation-mode.spec.ts` pass: token lifecycle (create→public 200 notes-free→bogus 404), expiry-0 immediate EXPIRED, list never leaks token, outsider create 403/404, UI revoke→public 404, mode counter/notes/timer/keyboard/overview/Escape, public page renders then unavailable after revoke |

## §4 Deferrals

- No per-share slide subsetting or password protection
  (token + expiry + revoke only, per blueprint).
- Public bundle has no rate limiting beyond the token-length
  guard; platform-level throttling is a deployment concern.
- Mode overlay does not use the native Fullscreen API (overlay
  is viewport-filling; browser fullscreen can be layered later).

# 24 — Public share pages (no login)

_Sources: `app/share/[token]/page.tsx` · `app/shared/presentations/[token]/page.tsx` · created from CollaborationPanel / Presentations share_

## Purpose

Tokenized read-only previews anyone can open — the product's
distribution surface. Two variants:

## A. Generic resource share — `/share/[token]`

- **States**: loading → content or "Link unavailable" (`h1`) for
  invalid/expired/revoked tokens.
- **Content**: kind + access badge, shared-resource title
  (`data-testid="shared-resource-title"`), plain-text rendered
  content. No chrome, no nav, no actions.
- Data: `previewSharedResource(token)` via the collaboration client.

## B. Shared presentation — `/shared/presentations/[token]`

- **States**: `aria-label="Shared presentation loading"` →
  `aria-label="Shared presentation"` content, or
  `aria-label="Shared presentation unavailable"` ("This share link
  is not available").
- **Content**: deck title (`h1`), slide-by-slide read-only rendering
  using the presentation renderer (doc 16).
- Revocation switches the same URL to the unavailable state
  (verified lifecycle).

## Lifecycle

Create in CollaborationPanel → Share slot (token URL shown **once**)
→ recipient opens → owner revokes → unavailable. Guest accounts
(resource-scoped) can be granted READ/COMMENT beyond anonymous links.

## Redesign direction

- Both pages need a branded minimal shell: Framelyt wordmark,
  "Shared via Framelyt" footer, expiry/revocation status line,
  presentation variant gets prev/next + slide counter + print CSS.
- Security copy must stay honest: anonymous read-only, no data
  beyond the shared resource, token is the credential.

## Accessibility

Landmarks per state (labelled sections above), `h1` once, keyboard
slide navigation on the presentation variant.

## As built — branded share wave (2026-12-31)

- Both variants wear the branded minimal shell: Framelyt wordmark line, token card, honest footer ("Anonymous and read-only — anyone with this link can view…"). All landmarks/testids preserved (`shared-resource-title/content`, `Shared presentation[/unavailable|loading]`, h1 once per state); this shipped with zero product copy changes beyond the security line.
- **Presentation viewer** is now one-slide-at-a-time per the prototype: Previous/Next slide buttons (ends disabled), `Slide X of N` counter (`shared-slide-counter`), ←/→ keyboard navigation, slide content (`SlideRenderer`) untouched as data. All slides stay mounted (inactive screen-hidden) so **print stacks every slide** (`@media print` page-break rule in `globals.css`; controls/footer print:hidden). Loading states use the new `ui/Skeleton` primitive.
- Verified: `wave5-surfaces` share test (viewer navigation + generic link title), `collab-sharing` lifecycle, `presentation-mode` public-page asserts, `presentation-security`; screenshots `wave5-share-{light,dark}.png` (slide 2 of 2).

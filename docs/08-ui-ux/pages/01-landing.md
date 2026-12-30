# 01 — Landing (`/`)

_Source: `apps/web/src/app/page.tsx` · `components/health-check.tsx` · site header in `app/layout.tsx`_

## Purpose

Entry point of the product. Today it is a minimal brand + API-health
probe page (**GAP**: not a marketing landing yet). The redesign must
turn it into the real product front door while the health probe moves
to a diagnostics surface (status bar already shows API state in-IDE).

## Layout zones (current)

1. **Site header** (shared, from root layout): wordmark "Framelyt"
   (`/`), nav links Workspace (`/workspace`), Settings (`/settings`),
   Login (`/login`), theme toggle (light/dark).
2. **Hero block**: `h1` "Framelyt PM", one-line muted subtext.
3. **Health-check card** (`health-check.tsx`): probes the API health
   endpoint and renders live/degraded/unreachable state.

## Components

| Component                 | File                          | Role                                       |
| ------------------------- | ----------------------------- | ------------------------------------------ |
| Root layout / site header | `app/layout.tsx`              | Brand, nav, theme toggle, auth-aware links |
| Landing page              | `app/page.tsx`                | Hero copy                                  |
| HealthCheck               | `components/health-check.tsx` | API liveness widget                        |

## Interactions & data

- No forms. Links navigate to `/login` or `/workspace` (auth-guarded
  downstream). Health probe polls the backend health endpoint.
- Signed-in visitors are not auto-redirected here today.

## States

- Loading: health card pending. Error: health card shows degraded/
  unreachable copy. Theme: `.dark` class on root (see doc 25).

## Redesign direction (high-end)

- Full product landing: hero with product narrative ("from idea to
  launch in one workspace"), live IDE visual (screenshot/marquee of
  the real shell), studio showcase grid (the 13 FEATURES), social
  proof strip, pricing/CTA footer. Keep a compact status/health pill
  in the footer, not the hero.
- Preserve the site-header contract (Framelyt / Workspace / Settings /
  Login + theme toggle) so deep links keep working.
- Motion: restrained reveal-on-scroll; respect `prefers-reduced-motion`.

## Accessibility

Semantic `h1` once, nav landmarks from layout, visible focus rings,
contrast ≥ 4.5:1 for muted text on both themes.

## As built — Wave 1 redesign (2026-12-30, from `prototype_ui/html/landing.html`)

Production landing now follows the prototype layout with real data:

- **Site header** (`components/site/site-header.tsx`): card with Brand
  (`components/site/brand.tsx`), Primary nav (Workspace, Settings, Login,
  Status → `/#status`), live `StatusBadge` (real `getHealth()`), and an
  "Open Workspace" button-link. Footer (`site-footer.tsx`) carries the
  mono copyright + 3-way System/Light/Dark theme switch.
- **Hero** (`components/landing/landing-hero.tsx`): blush-glow panel,
  chip, H1 "AI-Native Product Development IDE", prototype copy, CTAs
  "Check API health" (real re-check) and "Launch IDE Shell" (`/workspace`).
- **Telemetry card** (`components/health-check.tsx`, `TelemetryCard`):
  CSS radial-gradient orb replaces the prototype's external photo; stats
  are real — API status, client-measured latency ms, last-checked time.
  No fake BullMQ/99.98% numbers. Auto-checks on mount via
  `components/site/use-api-health.ts`; errors render `role="status"`.
- **Directory**: Product (Workspace/Settings/Login routes) and System
  (API Health `#status` with live badge, Theme `#theme`, Session sign-in)
  tiles — every tile a real destination, no dead `#` links.
- Verified by `tests/e2e/landing-login-redesign.spec.ts` + smoke; the
  smoke landing-heading expectation updated to the new H1.

## Fix pass (2026-12-30)

- **One health fetch:** `ApiHealthProvider` (`components/site/health-context.tsx`)
  in the root layout; header pill, telemetry card and hero button share a
  single `useApiHealth()` instance (Wave 1 fired three).
- **CTA hierarchy:** primary "Open Workspace" → `/workspace`; "Check API
  health" demoted to a secondary button with live status dot. The
  misleading "Launch IDE Shell" label (it linked to the list) is gone.
- **Copy:** hero subcopy no longer claims BullMQ telemetry; describes the
  actual lifecycle (research → requirements → decisions → analytics).
- **Features grid** replaces the filler Product/System directory: six
  studio cards (Research, Canvas, Documents, Requirements, Roadmaps,
  Decisions) linking `/workspace`. `#status` anchor preserved.
- Verified by `tests/e2e/redesign-fixes.spec.ts`.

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

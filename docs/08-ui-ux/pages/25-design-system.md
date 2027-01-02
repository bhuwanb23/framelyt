# 25 — Design system & global states (current → target)

_Sources: `apps/web/src/app/globals.css` · `components/ui/button.tsx` (the only primitive) · `app/layout.tsx` · `app/error.tsx`_

## Current tokens (as built)

CSS custom properties on `:root`, dark values under `.dark`:

| Token             | Light        | Dark                           | Use                                               |
| ----------------- | ------------ | ------------------------------ | ------------------------------------------------- |
| `--background`    | `#ffffff`    | `#0a0a0a`                      | Page/shell backdrops                              |
| `--foreground`    | `#171717`    | `#ededed`                      | Primary text                                      |
| `--muted`         | `#595959`    | `#a3a3a3`                      | Secondary text (`style={{color:"var(--muted)"}}`) |
| `--border`        | `#e5e5e5`    | `#262626`                      | Hairlines, panel borders                          |
| `--font-sans`     | system stack | —                              | UI type (mono: `ui-monospace, monospace`)         |
| Chat code colours | light set    | `.dark .chat-code-*` overrides | Assistant markdown code                           |

Theme: class-based `.dark` toggled by `theme-toggle.tsx` (header) and
the profile menu. Tailwind `dark:` variants pair with the tokens.

## Current component reality

- **One shared primitive**: `components/ui/button.tsx`. Everything
  else is ad-hoc Tailwind in feature components (repeated
  `inputClass`/`btnClass` string constants per panel).
- Panels use a consistent hand-rolled grammar: `border-t pt-3`
  sections, `text-sm` headings, underlined text-buttons for row
  actions, red-600 `role="alert"` errors.
- **No icon set** in chrome (text/SVG inline), **no chart library**
  in the shell (analytics/presentations render their own SVG),
  no skeleton component system (per-page spinners/skeletons).

## Global states inventory

| State        | Where                   | Pattern                                        |
| ------------ | ----------------------- | ---------------------------------------------- |
| Route error  | `app/error.tsx`         | "Something went wrong" + retry                 |
| IDE gate     | project page (doc 05)   | skeleton → sign-in / not-found / retry blocks  |
| Panel errors | every studio panel      | inline `role="alert"` text, panel stays usable |
| Loading      | lists/panels            | text placeholders/skeletons (inconsistent)     |
| Empty        | explorer, lists, panels | muted guidance copy + create CTA               |
| Save state   | documents/canvas/tasks  | save-status indicators, OCC conflict DTOs      |

## Target design system (for the high-end redesign)

1. **Primitive library first** (in `components/ui/`): Button, IconButton,
   Input, Select, Textarea, Card, Badge/Chip, Tabs, Dialog, Drawer,
   Tooltip, Skeleton, Toast, EmptyState, Panel (section shell with
   title/actions), Toolbar. Migrate the repeated per-panel class
   strings into these.
2. **Tokens**: keep `--background/--foreground/--muted/--border`;
   add `--surface`, `--surface-raised`, `--accent`, `--success`,
   `--warning`, `--danger`, radius scale, spacing scale, shadow scale,
   z-index layers (docks < dialogs < palette < toasts).
3. **Typography**: deliberate scale (display/title/body/caption/mono)
   replacing ad-hoc `text-sm/text-xl`; tabular numbers for metrics.
4. **Iconography**: adopt one stroke icon set (Lucide-style) for
   chrome/nav/actions; keep text labels alongside in nav.
5. **Motion**: 150–250ms ease-out panel/dialog transitions;
   `prefers-reduced-motion` respected; canvas/presentation exempt
   where interaction-driven.
6. **A11y contract**: landmarks already stable (`IDE shell`, `Editor`,
   per-panel aria-labels) — preserve during restyle; focus-visible
   rings everywhere; dialogs trap focus + Esc; error text always
   `role="alert"`.
7. **Dark mode parity**: every new surface ships both themes;
   charts/canvas/presentation renderers take theme tokens.

## As built — Wave 1 foundation (2026-12-30)

Implemented from the `prototype_ui/html` Stitch design system:

- **Tokens** (`app/globals.css`): warm blush semantic vars
  (`--primary #211A1A`, `--secondary-container #F7ECEB`, surface scale,
  outline, success/warning, `--blush-tint`) for light + `.dark` dark
  values from the prototype. Legacy `--background/--foreground/--muted/
--border` remapped to the new palette so IDE/existing pages restyle
  without code changes.
- **Tailwind theme** (`tailwind.config.ts`): semantic colors bound to
  the CSS vars, type scale (display-lg 44/−0.9 … mono-sm), radii
  6/10/12/16/22, gutter spacing, 120/220/150ms transitions.
- **Fonts**: Red Hat Text (display/headline), Instrument Sans
  (title/body/label), Red Hat Mono via `next/font/google` self-hosted
  variables (`--font-red-hat`, `--font-instrument`, `--font-red-hat-mono`).
- **Icons**: `lucide-react` (aria-hidden by default, `size` prop).
- **Primitives**: `Button` gained variant/size + exported
  `buttonClassName` for link-styled buttons (backward-compatible);
  new `Input` and `Badge`. Remaining target primitives (Select, Card,
  Dialog, Skeleton, …) land with their page waves.
- **Theme**: 3-way System/Light/Dark segmented switch
  (`components/theme-toggle.tsx`, persists `framelyt-theme`,
  `prefers-color-scheme` listener in system mode).
- **Site shell** (`components/site/`): Brand, SiteHeader (slim variant
  on `/login`), SiteFooter, StatusBadge + `useApiHealth` hook — the
  connected frame every subsequent page wave reuses. IDE routes still
  hide header/main/footer via `IdeChrome`.

## As built — Wave 2 additions (2026-12-30)

- **AppFrame** (`components/workspace/app-frame.tsx`): shared shell for
  workspace-area pages — collapsible left rail (brand switcher, ⌘K
  search focusing the in-page search input, Primary nav with
  `aria-current`, dark profile card from the real session) + top bar
  (ask/command, live StatusBadge, New Workspace action, session
  initials, Sign out). SiteHeader/SiteFooter hide on `/workspace*` so
  these pages have exactly one chrome. New shared `panel` grammar:
  rounded-xl border + surface-container-lowest + shadow-sm cards.
- **Theme init:** root layout now carries an anti-FOUC inline script
  applying the saved/system theme before first paint on every route
  (Wave 2 hides the footer theme switch on workspace pages, so the
  class must not depend on ThemeToggle mounting). ThemeToggle remains
  the interactive control on landing/login/settings chrome.
- **Button:** `whitespace-nowrap` added to base classes (top-bar
  actions never wrap).

## Fix pass additions (2026-12-30)

- **ApiHealthProvider** (`components/site/health-context.tsx`): one
  health fetch per page load shared via context (header pill, landing
  telemetry, hero recheck button always agree).
- **WorkspaceGate** (`components/workspace/workspace-gate.tsx`): shared
  sign-in / not-found blocks for workspace-area routes (401/404),
  modeled on the IDE project-route gate. Home gate lives in
  `WorkspaceHomeFrame`; list gate on load-401.
- **Contextual rail nav model:** items render only with their context
  (Workspaces always; Workspace Home with `workspaceId`; Open IDE with
  `projectId`) — never a self-loop fallback. Mobile chip nav row under
  the top bar mirrors the same items. Sign-out lives in the rail
  profile card, not the top bar.

## IDE wave additions (2026-12-30)

- **Command-centre chrome model:** breadcrumb top bar with icon actions
  (aria-labels are the contract; icons are decorative), icon sidebar nav
  with `aria-current` pills, kind-icon tab strip, dark primary status
  bar with health dot, AI dock with mode pills, pill-tab bottom panel.
  Section-panel interiors intentionally untouched — they inherit tokens.
- **Gate visual language reuse:** IDE route gates/cards match
  `WorkspaceGate` (icon tile + primary button) while keeping their own
  copy ("Project not found", "Back to workspace" → workspace home).

## Studios wave additions (2026-12-30)

- **Panel token (shared):** `rounded-xl border border-outline-variant
bg-surface-container-lowest p-4 shadow-sm` with headline headings —
  used by Research/Ideation interiors; badges map to semantic container
  tokens (success/warning/error/primary/secondary), never raw palette
  classes, so every studio adapts to dark mode by construction.
- **Canvas dot grid:** `.canvas-dot-grid` utility (radial-gradient,
  `--outline-variant` dots on `--surface-container-low`); SVG selection
  chrome uses `var(--primary)`, not hard-coded hex.
- **Documents/Strategy/Requirements/Roadmaps wave (2026-12-31):** the
  document toolbar became a floating token card and the selection menu
  a primary pill; the Strategy studio was built new on
  `PRODUCT_STRATEGY` documents + `GOAL` entities + the decisions API
  (real summary counts, embedded `DocumentEditor` narrative); the
  Requirements navigator/workbench became token cards with a real
  list-density toggle, and all 19 panels swapped legacy tokens
  (`muted-foreground`/`destructive`/`accent`) for semantic ones;
  Roadmaps panels converged their inline CSS vars onto
  `--outline-variant`/`--on-surface-variant`/`--error` while keeping
  meaning-encoding SVG data colors. Three pre-existing E2E ambiguities
  (duplicate "Generate with AI" explorer buttons, the collab dock's
  second "Focus mode" toggle, duplicated reference chips) were repaired
  by scoping spec locators — no product contracts changed.
- **Execution/Decisions/Presentations/Analytics wave (2026-12-31):**
  explorer/navigator/inspector frames became token cards across the
  four remaining wired studios (Strategy was the only build-new); the
  Execution view switcher is a segmented pill bar over its monolith,
  Decisions panels converged their inline CSS vars and legacy tokens,
  Presentations cardified its three grid columns (margin-free — grid
  child margins shift scrollable-grid geometry and broke slide drag
  precision, caught and fixed via the editor spec), and Analytics
  panels swapped neutral/red/legacy classes for semantic tokens.
  Meaning-encoding colors stay hex by design: risk severities
  (Execution), slide content fills (Presentations), and chart series
  palettes (Analytics). Full existing suites re-verified end-to-end:
  execution 2/2, decision-* 24/24, presentation-* 24/24, analytics-*
  22/22, plus smoke/ide-shell spot-checks.
- Wave 4 (Graph/Assistant/Search/Palette, 2026-12-31). Graph: modes
  segmented card + controls card + canvas/legend/inspector chrome
  tokenized; **node-kind accent colors and export/risk colors kept as
  data colors** (same stance as SERIES_COLORS/risk severity).
  Assistant: visual convergence only (buttons/cards/bubbles/badges →
  semantic surfaces), mode pills stay `role=group` + `aria-pressed`;
  message-copy gained a textarea `execCommand` fallback for
  permission-less clipboard contexts. Search + Command Palette: both
  restyled to prototype dialog chrome, **separate overlays retained**
  (merge declined); palette already tokenized, vars converged.
  Verified: typecheck 21/21, build pass, ESLint clean, new
  wave4-surfaces 4/4, impact-graph + assistant ×5 +
  smoke/ide-shell-redesign/document-workspace chunks green.
- Docs 21–25 final wave (2026-12-31). **Primitives landed consumed-by-
  surface:** `ui/tabs.tsx` (controlled tablist, roving tabindex +
  arrow/Home/End, panels stay mounted while hidden — first consumer
  the Collaboration dock), `ui/skeleton.tsx` (share-page loading).
  Card/Panel grammar continues as the shared token-card class string
  rather than a component (no consumer needed the component form).
  Reduced-motion: `[data-reduced-motion="reduced"]` rule in
  `globals.css` driven by the Settings Accessibility toggle.
  Collaboration became a tabbed dock (all 12 slots mounted, hidden
  panels; Focus Mode restores the prior tab); Explorer gained kind
  icons/indent guides + EntityPreview studio deep links; Settings
  shipped its real-wired subset (AI/Workspace deferred, no backend);
  share pages got the branded shell + one-slide viewer with print
  stacking. Verified: typecheck 21/21, web build pass, ESLint 0
  errors, wave5-surfaces 4/4, collab set green except
  `collab-journey-315` (pre-existing realtime-convergence flake in
  this environment — failure point wanders across 6 attempts, minimal
  repro + collab-doc/canvas pass, sync code untouched this wave),
  smoke/ide-shell/document-workspace + presentation-mode/security +
  workspace spots green.
- Auth route gating (2027-01-01): route protection moved to the edge —
  `apps/web/src/middleware.ts` (matcher `/workspace`, `/workspace/:path*`,
  `/settings`) redirects cookie-less requests to
  `/login?callbackUrl=<attempted path>` before render; login validates
  and honors the callback (fallback `/workspace`); the three in-page
  sign-in gates became `SignInRedirect` backstops (workspace list/home,
  IDE project route, Settings profile). Public/protected table:
  public `/`, `/login`, `/share/[token]`, `/shared/presentations/[token]`;
  protected `/workspace*`, `/settings`. Verified: typecheck 21/21,
  build (edge bundle), ESLint clean, new `auth-gating` 3/3 + updated
  anonymous specs in smoke/ide-shell-redesign/redesign-fixes +
  logged-in spots (wave5-surfaces, workspace-redesign) green.

## As built — RouteShell: one shell map for every route (2027-01)

Standing pattern: chrome is chosen structurally in `components/site/route-shell.tsx` by pathname — no CSS hiding, no per-page header checks.

| Route                                       | Chrome                                                                      |
| ------------------------------------------- | --------------------------------------------------------------------------- |
| `/`                                         | SiteHeader + 1280px column + SiteFooter (only route with marketing chrome)  |
| `/workspace`, `/workspace/:id`, `/settings` | Global `AppFrame`: flush full-viewport rail + topbar + padded scroll region |
| IDE project route                           | Immersive own chrome, full viewport (unchanged)                             |
| `/login`, `/share/*`, `/shared/*`           | Bare full-height; pages carry their own branding                            |

`SiteHeader`/`SiteFooter` lost their pathname self-hiding branches (landing-only now). E2E: auth-gating/smoke/landing-login/ide-shell/redesign-fixes/workspace-redesign/wave5-surfaces green (2 intentional spec updates: login bare-chrome assertions, settings name-prefill poll); screenshots `shell-{landing,login,workspaces,home,settings,ide}-{light,dark}.png`.

## As built — persistent AppFrame + app palette/modal (2027-01, broken-flow fix)

Standing pattern update: `RouteShell` owns the **single persistent `AppFrame`** for app routes — pages render content only, so sidebar/topbar state (collapse, ⌘K) survives soft navigations. Shell chrome additions mounted once in AppFrame: `AppCommandPalette` (⌘K/search buttons: nav, settings-section deep links, live workspace switcher, create/theme/sign-out) and `CreateWorkspaceDialog` (topbar New Workspace from anywhere; success lands in the new workspace home). Supporting flow repairs: session-aware `SiteHeader` (Login only when anonymous), landing `#status` anchor exists, soft sign-out (no full reload), rail brand → `/workspace`, skeleton `loading.tsx`, keyed `.shell-content-enter` route animation (reduced-motion collapsed by existing global rules). Verified: new `app-shell-flow` 3/3 (palette nav, modal create, collapse persistence + session header) + chunks auth-gating/smoke/landing-login/ide-shell/redesign-fixes (20) + workspace-redesign/wave5-surfaces/goldens (8) green; screenshots `flow-{palette,modal}-light.png`, `flow-settings-dark.png`, `flow-palette-dark.png`.

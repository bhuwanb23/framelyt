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

# Subphase 3.1.11 — UX Polish and Accessibility

Status: **Done Dec 15, 2026.** Gates pass: build 15/15, typecheck 21/21, lint 15/15, all package tests 30/30, E2E 15 passed (4 new in `tests/e2e/accessibility.spec.ts`), secret scan 319 files. Axe reports zero critical and zero serious violations on the IDE page and the open palette, with the color-contrast rule off. Contrast is fixed by hand instead: light muted text is now #595959. Real limits stay: no toast system, no WCAG certification claim, axe checks only the pages named here.
Date: Dec 15, 2026. Prerequisite: 3.1.10 done.

## 1. Goal (from user)

Make the IDE feel like a professional development environment: minimal clutter, strong typography, neutral surfaces, consistent spacing, subtle motion, clear focus states, fast keyboard use, accessible contrast, predictable navigation. Features: keyboard access, screen reader labels, focus management, reduced motion, tooltips, contextual empty states, error recovery, responsive behavior, loading skeletons, consistent notifications.

Acceptance: "Core IDE workflows can be completed with keyboard navigation, and automated accessibility checks report no critical violations."

## 2. What exists today (verified in code)

- Dialogs (palette, global search, close confirm) have `role=dialog` / `alertdialog` and focus the input on open, but focus is not trapped and does not return to the opener on close.
- Palette and search inputs use `outline-none` with no replacement. Resize handles use `focus:outline-none`; only an inner 1 px line changes on focus. Keyboard users cannot see focus well.
- `animate-pulse` loaders ignore the OS reduced-motion setting. No global motion rule exists.
- Editor section forces `minWidth: 480` on all screens. Below 480 px the page overflows sideways.
- Tab bar: arrows move the active tab but focus stays on the old button. `role=tab` on a span wraps two buttons (invalid nesting). No roving tabindex.
- Palette/search option rows are `<button role=option>`. A button inside a listbox is not valid; screen readers may misread them.
- Skip link does not exist. Landmarks: header/nav/footer exist; editor is a section with aria-label.
- Empty states exist in explorer, search, bottom panel, AI panel. Loading skeletons exist on page gate, editor, explorer, search. Error lines use `role=alert` in most places. Notes use `role=status` in explorer only.
- Tooltip = native `title` on key controls (search, commands, handles, status items). Good enough; no custom tooltip system.
- No automated accessibility check exists in the repo. Package has no axe-core.

## 3. Lock for 3.1.11 (smallest honest build)

### Global styles (globals.css)

- Visible focus ring: `:focus-visible` gets a 2 px outline using `--foreground`. Inputs that remove the outline get the ring via a utility class instead.
- Reduced motion: `@media (prefers-reduced-motion: reduce)` stops animations and smooth scrolling/transitions.
- Contrast: `--muted` darkens in light mode from #737373 to #595959 (passes AA on white for small text). Dark mode muted stays #a3a3a3 (passes on #0a0a0a).
- Skip link class: visually hidden until focused, then pinned top-left.

### Focus management (one small hook)

- `useDialogFocus(open, ref)` — on open: remember the opener, focus the first control, trap Tab inside, on close: restore focus to the opener. Used by palette, global search, close-confirm dialog.
- Palette and search: option rows become real listbox options (div with role=option, id, click and mouse enter keep current behavior). Input gets `aria-expanded`, `aria-controls`, `aria-activedescendant` pointing at the active option id. E2E locators use `getByRole("option")`, which still matches.
- Close confirm: auto-focus Cancel (safe default), trap Tab, restore focus on close.

### Keyboard paths

- Tabs: roving tabindex (active tab button tabbable, others -1), ArrowLeft/Right moves focus and activates (automatic activation, matches current behavior), Home/End jump to first/last. Keep Ctrl+Tab and Alt+1..9.
- Resize handles: visible focus ring replaces `focus:outline-none`. Inner line thickens on focus.
- Explorer rows already arrow-navigate within a list. Add Home/End. Menu buttons keep aria-haspopup/expanded.
- Global shortcuts documented in the palette footer (exists) plus a Shortcuts section in the profile menu shows the main keys in plain text.

### Responsive

- Editor minimum width applies only at lg and up (`lg:min-w-[480px]` style via media query in CSS, not inline for small screens). Below lg the center is fluid; sidebar and AI panel already collapse/hide below breakpoints.
- Top bar already wraps. Palette/search dialogs already cap at 92vw/94vw.

### Screen reader and status

- Skip link "Skip to editor" first in the IDE shell, targets the editor region (`id="ide-editor-region"`, tabindex -1).
- Status announcements: explorer note becomes a polite live region (exists). AI panel error gets `role=alert` (already a div; add role). Bottom panel run errors already alert. Editor save/conflict messages keep `role=alert`.
- Dirty dot in tabs: button label already says "unsaved changes". Add sr-only text to pinned marker (emoji is aria-hidden by wrapping span).

### Empty states, loading, errors (mostly exist; small fills)

- Explorer group empty text exists ("Nothing here yet"). Add one next action line: "Create a document from the command palette (Ctrl+K)." in the Recent files empty state.
- Loading skeletons exist. Add `aria-busy`/`role=status` sr-only text where missing (explorer loading block gets sr-only "Loading explorer…").
- Error recovery: gate error page gets a Try again button that reloads the gate check without a full page reload. Palette/search errors stay inline with role=alert (done).

### Automated checks

- Install `@axe-core/playwright` (dev only) and run axe on the IDE page and the palette dialog in a new E2E spec. Gate: zero critical and zero serious violations. Report counts in the plan file. If axe flags issues we cannot fix honestly in this subphase, record them as known limits with counts, never hide them.
- Keyboard E2E: open palette by keyboard only, arrow to a command, Enter, tab opens; Ctrl+Tab switches; focus visible check via `document.activeElement`; resize handle arrow key changes value; reduced-motion media emulation still renders.

### Boundaries

- No new UI library, no theme redesign, no layout change beyond the small-screen editor minimum. Visual polish = focus rings, contrast, spacing consistency only where noted.
- No full WCAG certification claim. Target is AA-oriented with zero critical axe violations on the checked pages.
- Notifications: existing error/status text stays per surface. No toast system in this subphase (recorded as future work in the plan).

## 4. Tests and gates

- New E2E `tests/e2e/accessibility.spec.ts`: axe on IDE + palette (0 critical/serious), keyboard-only flow (palette → open artifact → Ctrl+Tab → Ctrl+S save), focus trap Tab stays in dialog, reduced-motion page still works, 375 px viewport no horizontal overflow (scrollWidth <= clientWidth + 1 on shell).
- Full gates: format, build, typecheck, lint, API tests, E2E, secret scan. Update this file, tracker, architecture doc. No commit unless user asks.

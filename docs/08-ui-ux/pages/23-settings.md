# 23 — Settings (`/settings`) — stub today, target spec here

_Source: `apps/web/src/app/settings/page.tsx` (stub: `h1` "Settings" + "Workspace settings land with their features")_

## Current state

A placeholder page reached from the site header. Real settings are
scattered: collaboration preferences (quiet hours, presence,
notifications, default reviewers) live in the sidebar collaboration
stack (doc 21), theme toggle in header/profile menu, team/member
management in TeamPanel.

## Target IA (for the redesign)

| Section                | Contents                                                    | Source today              |
| ---------------------- | ----------------------------------------------------------- | ------------------------- |
| Profile                | Name, email, password change, sessions                      | Better Auth account APIs  |
| Appearance             | Theme (light/dark/system), density                          | `theme-toggle` (doc 25)   |
| Notifications          | Kinds on/off, quiet hours, digest cadence                   | Preferences slot (doc 21) |
| Collaboration defaults | Default reviewers, review due days, dashboard filters       | Preferences slot          |
| Presence               | Show presence to collaborators, status                      | Preferences slot          |
| Workspace              | Members & roles, teams, guest grants, share-link management | TeamPanel + Share slot    |
| AI                     | Default model, provider status, token usage                 | Assistant panel settings  |
| Accessibility          | Reduced motion, focus outlines, keyboard shortcut reference | New                       |

## Layout direction

- Route page with left section nav (like a settings app), deep-linkable
  sections (`/settings?section=notifications`), real form controls
  with dirty-state save bars. Migrate the Preferences slot content
  here and leave a shortcut in the sidebar stack.
- Keep `/settings` URL (site header already links it).

## As built — real-wired subset shipped (2026-12-31)

- `/settings` is a real page (user-approved subset — AI and Workspace sections **deferred**, absent from nav, no fake controls): prototype split with `aside aria-label="Settings sections"` nav (`aria-current` on the active section) + one section card; `?section=<key>` deep links; default section Notifications per prototype.
- **Shipped sections, all wired:** Profile (Better Auth session email, rename via `updateUser`, password change via `changePassword`, session list/revoke via `listSessions`/`revokeSession` — new exports in `lib/auth-client.ts`) · Appearance (existing 3-way ThemeToggle) · Notifications (quiet hours + muted kinds) · Collaboration defaults (`defaultDueDays` real; reviewer-ids/saved-filters noted as owned by their surfaces) · Presence (`presenceVisible`) · Accessibility (real shortcut reference + reduced-motion toggle persisted to `framelyt-reduced-motion`, honored by a `globals.css` `[data-reduced-motion]` rule).
- Preferences logic was extracted to `collaboration/preferences-fields.tsx` (hook + field components) shared with the sidebar Team tab — one optimistic-save implementation; sidebar `pref-*` testids unchanged.
- Verified: `wave5-surfaces` settings test (section switch, deep link, reduced-motion persistence); screenshots `wave5-settings-{light,dark}.png`.

## As built — inside the global AppFrame shell (2027-01, shell unification)

- `/settings` now renders inside `AppFrame` like every other app page (flush rail with Settings active + shared topbar; AppFrame's content gets a padded scroll region, so the page's own `p-6` was dropped — readable `max-w-6xl` measure kept). Previously it sat standalone under the marketing site header with no app sidebar. Sections, `?section=` deep links, testids, and the anonymous `SignInRedirect` backstop unchanged; `wave5-surfaces` settings test gains an `expect.poll` on the profile-name prefill (effect flush vs visibility race exposed by the faster shell).

## As built — shell-mounted, section param stays live (2027-01, broken-flow fix)

- AppFrame is no longer mounted by this page: `RouteShell` owns the one persistent instance for all app routes (no sidebar remount when navigating here). The page also now syncs its active section when `?section=` changes without a remount (effect on `paramSection`) — same-page deep links from the new app palette switch sections correctly; previously the param was read only on mount.

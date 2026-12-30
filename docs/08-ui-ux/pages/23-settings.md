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

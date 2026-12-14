# Phase 1.3: Frontend Foundation (as sent by user)

Goal: create the Next.js application that will eventually host the OneSource IDE.

## 1.3.1 Application setup

- Next.js App Router.
- React and TypeScript.
- Tailwind CSS.
- Global styles.
- Font configuration.
- Application metadata.
- Error boundaries.
- Loading states.

## 1.3.2 UI foundation

- shadcn/ui.
- Design tokens.
- Typography.
- Spacing system.
- Color system.
- Light and dark themes.
- Responsive breakpoints.

## 1.3.3 Routing foundation

Initial routes: `/`, `/login`, `/workspace`, `/workspace/[workspaceId]`, `/settings`. Workspace routes may initially use mock data.

## 1.3.4 Frontend API client

- Typed API client.
- Request configuration.
- Error normalization.
- Authentication-aware requests.
- Request cancellation.
- Loading and retry patterns.

## 1.3.5 Application state

Boundaries between: server state; UI state; editor state; persisted workspace state. Avoid a large global store before actual requirements justify it.

Acceptance gate: the frontend starts, navigation works, themes switch, and a basic API request succeeds.

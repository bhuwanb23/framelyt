# Phase 1.7: Authentication Foundation (as sent by user)

Goal: establish secure identity and session management.

## 1.7.1 Authentication setup

Configure Better Auth as the proposed identity provider library.

## 1.7.2 Initial authentication methods

Email/password login; Registration; Logout; Session persistence; Password reset; Email verification. External OAuth providers can follow later.

## 1.7.3 Session security

Secure cookies; HTTP-only cookies; appropriate SameSite policy; CSRF protections; session expiration; session invalidation.

## 1.7.4 Route protection

Protect authenticated application routes and API endpoints.

## 1.7.5 Workspace authorization foundation

Membership roles: Owner, Admin, Member, Viewer. Full authorization policy enforcement expands in Stage 2. Stage 1 must already enforce workspace isolation on its implemented endpoints.

## Acceptance gate

An authenticated user can access their workspace but cannot access another workspace by changing an identifier.

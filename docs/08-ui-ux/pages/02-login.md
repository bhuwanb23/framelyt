# 02 — Login / Sign-up (`/login`)

_Source: `apps/web/src/app/login/page.tsx` · Better Auth session_

## Purpose

The only auth gate. Two modes in one page: **sign-in** and
**sign-up**, toggled in place. Success redirects to `/workspace`.

## Layout zones

1. **Site header** (shared layout — see doc 01).
2. **Auth card** (centered): `h1` switches "Login" ⇄ "Create account".
3. Mode-toggle button ("create an account" / sign-in link wording).

## Components & fields

| Element        | Notes                                                       |
| -------------- | ----------------------------------------------------------- |
| Name field     | Sign-up mode only                                           |
| Email field    | Both modes                                                  |
| Password field | Both modes (E2E uses `TestPass123!`)                        |
| Submit button  | Exact label "Create account" in sign-up; "Login" in sign-in |
| Mode toggle    | Button with /create an account/i copy                       |

## Interactions & data

- Client-side mode switch; submit calls Better Auth
  (`/api/v1/auth/sign-in/email`, `/api/v1/auth/sign-up/email`).
- On success: session cookie set → redirect `/workspace`.
- Errors surface inline (invalid credentials, duplicate email).

## States

- Default / sign-up mode / submitting (disabled) / error message.
  Hydration can reset field values — E2E uses retry-fill; the redesign
  should use uncontrolled or properly controlled inputs that survive
  hydration.

## Redesign direction

- Split-screen auth: left brand/story panel (product visual, rotating
  studio highlights), right focused form card. Keep both modes on one
  route. Add: password visibility toggle, inline field validation,
  Caps-lock hint, sign-in error shake-free alert region (`role="alert"`).
- Preserve exact accessible names used by tests where feasible
  ("Create account" button, name/email/password labels).

## Accessibility

Labels bound to inputs, `aria-describedby` for errors, focus moves to
first invalid field, autocomplete attributes (`name`, `email`,
`current-password` / `new-password`).

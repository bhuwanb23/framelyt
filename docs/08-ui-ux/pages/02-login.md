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

## As built — Wave 1 redesign (2026-12-30, from `prototype_ui/html/login.html`)

- **Slim header on `/login`** (`site-header.tsx` route-aware): Brand +
  live "All systems operational" `StatusBadge`; no Primary nav.
- **Floating auth card**: centered `max-w-md` card over a blush ambient
  glow, dynamic H1 ("Login"/"Create account") + subtitle, decorative CSS
  orb thumb, mono footer line "Framelyt PM Foundation Shell · Encrypted
  Session".
- **Fields**: prototype icon inputs (lucide Mail/Lock/User) on the new
  `Input` primitive; explicit `htmlFor`/`id` binding; password
  visibility toggle (`aria-label="Toggle visibility"` — deliberately
  avoids the word "password" so `getByLabel(/password/i)` stays
  unambiguous for the ~100 bootstrap specs). No prefilled demo values.
  "Forgot your password?" omitted: no reset backend exists (deferral,
  not a dead link).
- **Preserved contracts**: Better Auth sign-in/sign-up logic unchanged;
  submit texts "Sign in"/"Create account"/"Please wait…"; mode toggle
  button "Create an account"/"Login"; `role="alert"` errors; labels
  Name/Email/Password. Sign-in button renamed Login → Sign in after
  grepping specs (no button-name dependency on /login/i).
- Verified by `tests/e2e/landing-login-redesign.spec.ts` + smoke.

## Fix pass (2026-12-30)

- **Signed-in redirect:** `useSession()` — visitors with a session are
  bounced to `/workspace` (`router.replace`) instead of seeing the form.
- **Deduped footer:** the page-level mono line is removed; the site
  footer is the single footer on this route.
- **Honest network-error copy:** "Can't reach Framelyt right now. Check
  your connection and try again." (was a `pnpm --filter` dev instruction
  shown to end users). Credential/API errors still surface verbatim.
- Verified by `tests/e2e/redesign-fixes.spec.ts` (redirect) and the
  Wave 1 login spec (toggle/sign-up flow unchanged).

## As built — callbackUrl return (2027-01-01, auth gating wave)

- `/login?callbackUrl=<path>` is honored on all three post-auth exits (signed-in bounce, sign-in, sign-up): the value is validated (must be a single-slash absolute path, never `/login` itself) and falls back to `/workspace`. The edge middleware sets it when redirecting anonymous users from protected routes; `useSearchParams` is read inside a `<Suspense>` boundary (`LoginInner`).
- Verified by `tests/e2e/auth-gating.spec.ts` (sign-up from a gated `/settings?section=presence` lands back on that section; signed-in `/login?callbackUrl=/settings` bounces to `/settings`).

## As built — bare chrome (2027-01, shell unification)

- `/login` no longer renders the slim site header row: `RouteShell` (root layout) gives `/login` (and `/share/*`) a bare full-height column — the auth card centers in the viewport alone. Marketing header/footer now exist only on `/`. Card, mode toggle, password visibility, `callbackUrl` logic all unchanged; `landing-login-redesign` spec updated to assert the absence of banner/brand link.

# 182 — Wave K1: Security Hardening (3.11.23 part 1)

Status: COMPLETE 2026-12-24. Blueprint §27 security controls
(stage_3.11.md). Tracker:
`docs/07-development-plan/03-progress-tracker.md` row 3.11.23 (K1).

## MCP evidence (this wave)

- Serena (`project-0-framelyt-serena`, live): `find_symbol` schema
  fetch on authz helpers; `get_diagnostics_for_file` on
  `decisions-prompt.ts` → clean `{}`.
- Headroom (`project-0-framelyt-headroom`, live): security-test
  logs remain 0-saved class; NO-GO stands.

## §1 Verdict

Decision Intelligence fails closed under adversarial probing:
cross-project/cross-workspace isolation holds, forged versions and
mass-assignment are rejected, injection payloads are stored and
processed strictly as data, and the agent surface provably has no
approve/apply path.

## §2 Design changes

- **Prompt-injection delimitation** (`decisions-prompt.ts`): all
  user-supplied text in the three AI prompts (propose, classify,
  impact POTENTIAL) is wrapped in `<<<LABEL … LABEL>>>` blocks with
  an explicit untrusted-data guidance line; marker-spoofing
  substrings are stripped. Shape block + request marker stay
  outside/after (marker-LAST convention preserved). Fake-provider
  parsing unaffected (verified by rerunning all three specs).
- **Dead code**: removed unused `DecisionsReportsService.loadReport`
  dispatch (audit-surface hygiene).
- **Re-audit**: every Wave A–J endpoint asserts project access via
  its loader (404 for outsiders, smuggled ids rejected by
  project-match checks); strict zod inputs reject unknown fields
  (mass assignment); optimistic-concurrency writes return 409.

## §3 Tests / gates

| Gate                                                | Result                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck (turbo)                                   | 21/21                                                                                                                                                                                                                                                                                                                            |
| E2E `decision-security.spec.ts`                     | pass — cross-project restore 404, cross-project CR target 400, forged decision/CR versions 409, mass-assignment 400×2, injection title/comment round-trip verbatim, generate-operations valid shape under injection goal, agent ASK/PLAN 403 + approve/apply tools 400 (do not exist), viewer apply 403, outsider 404×5 surfaces |
| Prompt regression (detection/proposal/impact specs) | pass after delimitation                                                                                                                                                                                                                                                                                                          |
| Serena diagnostics                                  | clean                                                                                                                                                                                                                                                                                                                            |

## §4 Deferrals

- Performance/reliability controls + p95 benchmarks — Wave K2.
- Rate-limit tuning per endpoint — platform auth layer owns it.
- Content-level output DLP (DLP scanning of generated operations
  beyond schema validation) — Wave L §29 quality gates measure
  semantic behavior; DLP is out of scope for v1.

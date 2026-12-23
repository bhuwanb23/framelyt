# 163 — AI challenge engine (Stage 3.11.9)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §13 (3.11.9). Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.11.9. Serena/Headroom absent in-agent (per-wave check; bounded fallback, logs `brag-output\work\req311-wavei-*`).

## §1 Verdict

Gate **passed**: the critic identifies seeded weaknesses — on the real MiMo model (probe 9/9 first try) a thin "build custom authentication" decision surfaced security, maintenance/cost, and unconsidered-alternative challenges with severities; the fake-provider E2E asserts the same three dimensions deterministically.

## §2 Design

- Shared contracts in `packages/shared/src/decisions/challenge.ts`: five modes (CONSTRUCTIVE/ADVERSARIAL/TECHNICAL/CUSTOMER_VALUE/BUSINESS_RISK, default CONSTRUCTIVE), severity enum, challenge item (dimension, severity, challenge, evidenceBasis nullable, suggestedMitigation nullable), result with decision id/key + mode echo.
- `DecisionsChallengeService`: context assembly (DTO + evidence titles), per-mode instruction block, bounded-repair structured pattern, marker last (`DECISION_CHALLENGE_JSON_REQUEST` fake branch with seeded security/maintenance/alternatives critiques).
- Read-gated `POST /decisions/:id/challenge`; writes nothing.
- UI: assistant panel mode select + "Challenge assumptions" enabled; critique renders summary, severity-tagged challenges with mitigations, strongest objection.

## §3 Tests / gate

| Check                                 | Result                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| shared/ai-core/api builds             | clean                                                                                             |
| web build                             | clean                                                                                             |
| typecheck                             | 21/21                                                                                             |
| MiMo probe (`req311-wavei-probe.mjs`) | 9/9 first try (security, maintenance/cost, alternatives all surfaced; severities valid)           |
| E2E `decision-challenge.spec.ts`      | 1 passed (seeded dimensions, mode default TECHNICAL/CONSTRUCTIVE echo, outsider 404, UI critique) |

## §4 Honest deferrals

- Critique is advisory only — no persistence of challenges (regenerable on demand); persisting critique history is a later refinement.
- `focus` free-text is passed through in the prompt but not answered as a separate field.
- Mode coverage is prompt-level; no deterministic per-mode rules engine (by design — this is the AI surface, gated by probe + fake determinism).

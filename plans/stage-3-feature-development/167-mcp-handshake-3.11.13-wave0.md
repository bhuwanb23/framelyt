# 167 — MCP handshake (Wave 0 of 3.11.13–3.11.24)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §17 (3.11.13). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.13 Wave 0 row).
MCP evidence: Serena namespaces live this session (`project-0-framelyt-serena`, `project-0-framelyt-headroom`); onboarding completed; Headroom smoke + stats below.

## 1. Verdict

✅ GO. Both MCP servers reachable; Serena onboarding written; Headroom adopted only where it provably saves (see §2).

## 2. Design / evidence

- Serena `initial_instructions` read; `onboarding` tool run → 5 memories written: `mem:core`, `mem:tech_stack`, `mem:suggested_commands`, `mem:conventions`, `mem:task_completion` (style per `mem:memory_maintenance`).
- Serena smoke this session: `get_symbols_overview` on decisions services (changes service enumerated: create/list/get/update/transition/loadRow/impactDelta helpers) — symbol-level navigation works; `find_symbol`/`find_referencing_symbols` used per-wave thereafter.
- Headroom smoke (real log slice, `req311-final-units.log`, 531 tokens): transform `router:protected:error_output`, **tokens_saved=0**. Second class (tiny plaintext): `router:noop`, saved=0. Stats baseline: 2 compressions, 672 in / 672 out, 0 saved, store entries 2.
- Adoption decision (per plan criterion): **Headroom NOT adopted as a compression substitute** — bounded log slices + Serena symbol reads remain primary. Headroom compress/retrieve still invoked per content class at wave gates; any class with tokens_saved>0 gets adopted and recorded here.

## 3. Tests / gate

| Gate                                | Result                 |
| ----------------------------------- | ---------------------- |
| Serena onboarding memories written  | 5/5                    |
| Serena overview smoke               | pass                   |
| Headroom compress smoke (log class) | saved=0 (honest NO-GO) |
| Headroom stats baseline             | recorded above         |

## 4. Deferrals

- Headroom proxy-mode savings re-check only if a future content class shows tokens_saved>0.

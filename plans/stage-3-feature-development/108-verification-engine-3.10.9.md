# 108 — Acceptance & Verification Engine (3.10.9)

## Records

`POST /tasks/:id/verifications` stores method, evidence, reviewer, result (NOT_STARTED/PENDING/PASSED/FAILED/WAIVED) and a **criteria snapshot** frozen at record time. `GET` lists them; PASSED also writes `task.verified` activity + audit.

## Evidence rule (pure `checkVerificationRecord`)

A result only counts when evidence text is recorded — the system never claims an external test passed without a supplied result. WAIVED additionally requires a reviewer (reason lives in evidence). Enforced server-side with 400s.

## DONE ≠ VERIFIED

Verification never touches status: a BACKLOG task with a PASSED record reads `verified=true, status=BACKLOG`; a DONE task without one reads `verified=false`. DTO `verified` = any PASSED record (WAIVED records separately and does not flip it).

## UI

Editor verification panel: record list (result/method/timestamp/evidence/criteria snapshot), method+result+reviewer selects, evidence input, Record button; header badge shows VERIFIED state.

## Gates proven

Unit: evidence/reviewer rule matrix. API `Subphase 3.10.9`: PENDING→PASSED flow with frozen snapshot, verified flips while status stays BACKLOG, WAIVED without reviewer 400 / with reviewer 201, viewer list 200 + record 403, `task.verified` in history.

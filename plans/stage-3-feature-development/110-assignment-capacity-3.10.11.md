# 110 — Team Assignment & Capacity (3.10.11)

## Pure engines (shared)

- `estimateHours` — deterministic normalization: HOURS×1, DAYS×8, POINTS×4.
- `computeWorkloadHours` — sum over READY/IN_PROGRESS tasks assigned to the user.
- `suggestAssignees` — explainable scoring from **recorded** profile data only: +15/matched recorded skill (cap +45), +30 scaled by free-capacity ratio, −30 when over capacity; missing-info notes for unrecorded capacity/skills. Deterministic (id tiebreak). Never infers competence/availability from unrelated data; never assigns.

## API

- `PUT /projects/:id/tasks/member-profiles/:userId` (member+) — capacity/skills/unavailable-days, target must be a workspace member; audited.
- `GET /projects/:id/tasks/capacity` — per-member load vs recorded capacity + over-allocation flag.
- `GET /tasks/:id/assignment-suggestions?skills=` — ranked suggestions with reasons/missing-info.
- Assignment itself remains the manual PATCH (3.10.2) — authoritative by construction.

## UI

Studio capacity panel (load vs capacity, over-capacity flagged) and editor suggestion chips under the assignee select (click to pick; reasons shown inline).

## Gates proven

Unit: normalization/workload/scoring reproduce exactly (79-point case, over-allocation, determinism). API `Subphase 3.10.11`: two 8h READY tasks → 16h vs 10h capacity flagged over; skilled member ranked first with skill reason; suggestion leaves task unassigned; manual assignment to the non-top member sticks; viewer profile-write 403, outsider capacity 404.

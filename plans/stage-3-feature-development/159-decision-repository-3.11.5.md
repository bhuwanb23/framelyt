# 159 — Decision log & repository (Stage 3.11.5)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §9 (3.11.5). Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.11.5. Serena unavailable in-agent (bounded outline fallback per Wave 0); Headroom NO-GO — bounded detached logs (`brag-output\work\req311-wavee-*`) are the recorded substitute.

## §1 Verdict

Gate **passed**: the register is searchable/filterable by text, category, status, and owner; chronology can be reversed; supersession is surfaced on both list and detail DTOs; an authoritative-only view returns exactly the APPROVED, non-superseded decisions; review dates round-trip and render in the explorer.

## §2 Design

- List endpoint gained `order=asc|desc` over `createdAt` and `authoritativeOnly=true|false` (query strings) in `decisionListQuerySchema`.
- DTO gained `supersededByDecisionId`, `supersedesDecisionIds`, `reviewDueAt` (payload field, optional, NULL-safe in mapper).
- `supersessionMaps` in `decisions.service.ts` reads SUPERSEDES relationship edges and annotates list + detail. Entries are created lazily for both endpoints — the first E2E run caught the detail path dropping edges whose superseder wasn't in the requested id set; fixed and re-verified.
- Explorer gained status + category selects wired to the same query; rows show `review by YYYY-MM-DD` when a review date exists. No overdue filter in this wave (deliberately minimal; revisit with lifecycle governance in 3.11.11).

## §3 Tests / gate

| Check                             | Result                                                                                                                                                                      |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| shared build                      | clean                                                                                                                                                                       |
| api build                         | clean (after lazy-map fix)                                                                                                                                                  |
| web build                         | clean (after NonNullable category cast fix)                                                                                                                                 |
| typecheck                         | 21/21                                                                                                                                                                       |
| E2E `decision-repository.spec.ts` | 1 passed (supersession annotation list+detail, authoritative filter, asc/desc reversal, category/status/owner/DEC-key search filters, reviewDueAt round-trip, outsider 404) |

## §4 Honest deferrals

- No overdue-review surfacing yet; `reviewDueAt` is display-only until 3.11.11 governance.
- Supersession annotation covers SUPERSEDES edges only; full relationship traversal/discovery is 3.11.10.
- List cap remains 1000 rows/project (v1 bound from Wave B).

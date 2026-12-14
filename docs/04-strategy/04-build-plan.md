# Build Plan to Deadline (Dec 14–15)

All times IST unless marked EST. Hard deadline Dec 15, 11:45 pm EST = Dec 16, 09:45 IST.

## Dec 14 (now)

- [x] Research rounds 1–2; docs/ tree created; root dump removed.
- [ ] User picks concept 1/2/3 (default 1 Unscatter if silent), confirms student/age, team/solo, API key yes/no.
- [ ] Draft Devpost text skeleton + video script skeleton (even before build finishes).

## Dec 15 morning (IST) — evidence first, then build lock

| Time        | Task                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 9:00–9:30   | Recheck Devpost: overview, rules, dates, gallery (rivals + any rule updates). Email organizer only if team-size/eligibility unclear. |
| 9:30–11:00  | Run 3–5 interview/watch tests (`../01-empathize/04-interview-guide.md`). Fill quote + observation logs. Pick POV by tally.           |
| 11:00       | **Decision point:** concept locked. Cold-demo test with prefilled data. If Concept 2/3 core stalls, fall back to Concept 1.          |
| 11:00–13:00 | Build/fix core loop only. No new features.                                                                                           |
| 13:00       | **Feature freeze.** Bugs + polish only.                                                                                              |

## Dec 15 afternoon — submit early

| Time        | Task                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------- |
| 13:00–14:30 | Record demo video (script in `02-demo-script.md`). Upload, test link incognito.          |
| 14:30–16:00 | Finalize Devpost text with 4 criteria headings, credits, contributions, limits, sources. |
| 16:00–17:00 | Draft submit → incognito link check → final submit. Screenshot confirmation.             |
| 17:00       | **Submitted (target).** Buffer until 11:45 pm EST only for organizer-requested fixes.    |

## Tech defaults by concept

- **Concept 1 Unscatter:** static web app, rule-based parsing, localStorage, sample data button. Zero API dependency.
- **Concept 2 ProveIt:** prefilled demo cases + rule-based gap/teach-back checks; LLM optional behind key, never required for demo path.
- **Concept 3 Re-Entry:** timer + simulated pickup button (labelled simulation), last-note card, honest log. No phone permissions.

## Failure drills (10 min each, before recording)

1. Kill internet → core still demos from prefilled data.
2. Fresh incognito → first screen understandable muted.
3. Video link 404 drill → swap backup link in draft.

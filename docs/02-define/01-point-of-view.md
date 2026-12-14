# Define — Point of View (PM Track, Approved Dec 14)

Status: **Define active. Empathize desk phase closed by user decision. No build yet.**
Track pick: Cursor for PMs for small teams. Student track parked in `../01-empathize/summary.md` and old notes. Do not mix tracks in demo.

Plain words:

- POV = point of view. One sentence: who needs what because why.
- HMW = how-might-we. Problem stated as a design question.
- PM = product manager. Person decides what to build and why.
- Spec = written plan. What, why, for whom, scope out, done tests.

---

## 1. Primary POV (ONE — this governs all choices)

> **A founder or team lead with no full-time PM (User) needs one linked source that turns rough notes into a trusted spec, clear tasks, and audience-ready updates (Need) because today the same decision gets retyped across docs, tracker, and slides, so the why gets lost, copies go stale, and rebuild time crowds out customer work (Insight).**

Short form for Devpost text: _For small teams with no PM, one note becomes a cited spec, linked tasks, and a clean deck/update — edit once, all stay in sync._

Variants rejected:

- “PMs need AI writing help.” Too generic. ChatPRD owns it. Fails Originality.
- “Small teams need an all-in-one workspace.” Too broad. Fails Execution in one day.
- “Teams need better roadmaps.” Crowded (Aha/Productboard/Linear). Deck+spec chain is sharper for no-PM leads.

Secondary user (serves, does not drive scope): engineer who receives handoff. Engineer sees acceptance list + why linked. Do not build engineer-first features (no code, no sprint tooling) for demo.

Non-user (explicit): large product orgs with formal PMO, dedicated PM + roadmap team. They have budget/process/incumbents. Demo must not chase them.

## 2. Evidence behind POV (from Empathize, with strength)

| Claim                                          | Source in docs                                                                                                           | Strength                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| Work splits across tools; why lost             | SPM 2026: 40% multi-tool, 22.5% one system. Figma 2025: 7.6 categories avg, 71% more tools.                              | Strong                      |
| Feedback logged, rarely traced to choices      | Atlassian State of Product 2027 snippet: 4% trace every decision. Verify sample before poster use.                       | Strong claim, verify sample |
| Same truth rewritten per audience; stale decks | Atlassian live-roadmap case mechanism + SPM narrative break. Vendor hour claims Weak.                                    | Strong mechanism            |
| No time for strategy/customers/metrics         | Product Focus 2026 (n=677): 71% lack customer time, 60% disrupted. State of Product 2026: 49% lack planning/metric time. | Strong                      |
| Founder/lead does PM work early                | Startup PM grounded theory 2024; Kyte, PostHog, Balsamiq cases.                                                          | Medium-Strong               |
| AI trust risk without sources                  | Atlassian AI quality guide; ChatPRD reviews (confident weak-evidence risk).                                              | Strong risk                 |

Unknown, must not claim as fact:

- No interview yet with a real small team by this team. All voices published/vendor.
- HiFred live depth/price unknown. Hands-check pending (see `03-scope-metrics-risks.md` gate tasks).
- Whether leads value deck output or spec quality more when forced to pick.

## 3. How-Might-We questions (ranked)

Primary HMW (Devpost + build guide):

1. **How might we turn one rough note into a cited spec, owned tasks, and an exec-ready update in under 5 minutes, with no setup?** — Core chain. Demo hero.
2. How might we make every spec claim show its source, and flag claims with no source as “confirm me”? — Trust layer. Cheap, visible.
3. How might we split one spec into audience views (exec deck / team update / eng handoff) that update together when edited? — Linked-edit wow. Must show live.
4. How might we guide a non-PM lead through problem, user, evidence, scope-out, success metric, owner/date without PM jargon? — Guided path. Screen flow, plain labels.
5. How might we fit teams that live in free familiar tools (Sheets/Chat/Slides/Trello) with paste-in, no migration, no login? — Adoption. Anti-lock-in.

Parked HMWs (later, not demo): live tracker sync, feedback auto-theme ranking, metric ingest, multi-project portfolio. Each breaks day-one scope.

## 4. User pick (locked for Define, testable)

**Primary persona: “Lead-founder, team of 4–8, no PM.”**

- Jobs: talks to users, decides roadmap, writes spec at night, makes deck for investors/lead, assigns tasks in chat/tracker.
- Tools today (Hypothesis): Docs/Sheets, Slides, chat, Trello/Linear/Notion free tier, ChatGPT/Claude drafts.
- Quote placeholder: none. Do not invent. Fieldwork must supply real words before submission claims.

Persona variants to test in validation (pick fails if wrong):

- V1 No-PM lead (primary bet).
- V2 Working PM in small team (has craft, lacks time/linking). Acceptable fallback user if V1 unreachable; POV wording still holds (“no time to keep copies in sync”).
- V3 Product engineer (PostHog model). Only if leads unreachable; scope shifts to handoff clarity. Note as pivot risk, not plan A.

## 5. Core insights (Define level, from pains P1–P8)

1. Cost is chain breaks, not typing speed. Spec→tasks, spec→deck, decision→why. Fix breaks, not blank page.
2. Evidence must travel with claim, or AI polish destroys trust.
3. No-PM leads need craft guidance hidden in flow (questions, defaults, scope-out prompt), not PM textbook.
4. Free+familiar beats feature-rich. Zero setup + paste-in is adoption feature #1.
5. One source + linked views beats exports. Copies drift; views stay true.

## 6. Success definition (Define-level, detailed in file 03)

Demo succeeds if a cold judge in 90 seconds sees: messy note in → spec with source tags → tasks with owners → deck view → one edit propagates to deck+tasks. Plus test log with real timed rebuilds (target in file 03).

Define fails if: chain needs login/integration/live AI luck, deck looks broken muted, or value needs narration to explain.

## 7. Decisions locked / open

Locked Dec 14:

- Track = PM. User = no-PM lead primary.
- Wedge bundle = guided spec + evidence tags + linked outputs (one chain).
- Refusals: no everything-clone, no uncited facts as true, no detector-style scoring, no live integrations day one.

Open (Ideate/validation must close):

- Product name (avoid “Cursor” trademark; working label in docs: OneSource PM).
- Hero screen order: guided questions first vs paste-note first. (Recommend paste first, questions as fix-up; Ideate decides with test.)
- HiFred gap sentence. Blocked until hands-check.

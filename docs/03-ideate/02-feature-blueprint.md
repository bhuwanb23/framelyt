# Ideate — Full Feature Blueprint (Best of Rivals + Gaps Fixed)

**Vision:** The Cursor for product managers for small teams — one linked source for the full chain: discover → decide → specify → plan → align → track → learn. Zero setup. Every claim cited. Built for teams with no full-time PM first, expert PMs second.

Plain words first. PM jargon in brackets where needed.

- Source = note, call line, ticket, metric someone can point to.
- View = same spec shown for one audience (deck, update, handoff). View never copies; it renders.
- Agent = background helper that drafts/checks and waits for human confirm. Never auto-sends.

How to read tables: **Borrow** = proven rival feature we adopt. **Fix** = rival weakness we solve. **New** = gap no rival demos for no-PM small teams (verify HiFred live before claiming New in public).

---

## 1. Feature synthesis from rivals (what good looks like)

| Rival                     | Borrow (adopt)                                                                                            | Fix (their weakness → our answer)                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| HiFred                    | Full chain discovery→spec→handoff; learns workspace context; Ask spec 24/7                                | Unknown price/depth → transparent demo, sample-first, published limits. No context lock-in: paste works with zero connect |
| ChatPRD                   | 50+ templates; CPO-style critique/coach; transcript/note→PRD; push to Linear/Jira/Notion; Projects memory | Docs-only drift → linked tasks/deck views are native, not export copies. Confident slop → Unverified tags + confirm gate  |
| Cursor (PM page)          | Plugins/MCP context pull; automations; in-flow assist                                                     | Code-editor home + MCP setup pain → PM-native plain UI, paste-first, connect-later optional                               |
| Notion AI                 | Flexible docs/wiki; one hub feel; search across docs                                                      | Setup tax → prebuilt small-team system on open. No blank-page admin                                                       |
| ClickUp                   | Tasks/docs/status breadth; automations                                                                    | Config heaviness → 1 project, 3 statuses, defaults done                                                                   |
| Linear                    | Fast capture, triage, scoped issues, projects/cycles feel                                                 | Eng-only home → lead-friendly spec+deck home; tracker is output, not master                                               |
| Productboard Spark        | Feedback→themes→roadmap with citations; scoring discipline                                                | Maker/credit pricing + feedback-team heaviness → small-team free start; evidence graph light                              |
| Aha!/ProductPlan/airfocus | Strategy→roadmap→presentation flow; live dashboards/synced decks                                          | Price/process weight → Now/Next/Later simple roadmap; deck views auto from spec                                           |
| Dovetail/Enterpret/Canny  | Highlights, themes, request dedup                                                                         | Single-job silo → highlights feed spec claims directly (Phase 2+)                                                         |
| Granola/ChatGPT/Claude    | Meeting capture; long-doc synthesis; drafting speed                                                       | Blank-box amnesia → persistent project memory + source graph every session                                                |
| Amplitude/metrics tools   | Success metric tied to decision                                                                           | Metric silo → metric field in spec, review prompt linked to claim (Phase 3)                                               |

## 2. Gaps to win on (New — demo must show at least G1–G3)

- **G1 Zero-setup no-PM start.** Sample team + coach questions in plain words. Open → value in 90 sec. No admin, no templates to design, no connect wall.
- **G2 Evidence graph on every claim.** Claim → source line(s) → feedback/note. Unverified visible. Click travels. Human confirm logged.
- **G3 Linked audience views.** Spec edit propagates to deck, update, handoff, task rationale. Stale-copy problem dies visibly.
- **G4 Staleness/conflict alerts (Phase 2).** “Deck copy differs from spec” / “Metric date passed, review due.” Agents flag, human decides.
- **G5 Decision log.** Why chosen, alternatives cut, score+reason, date, owner. “Why did we build this?” answered in one click months later.
- **G6 Small-team pricing shape (business vision).** Free for tiny team/1 project; per-workspace flat tiers, not per-seat AI-credit punishment. (Final pricing tested later; do not promise in hackathon text beyond demo free.)
- **G7 Paste-first, connect-later.** All core value with paste/upload. Integrations deepen, never gate.

## 3. Full feature inventory by module (12 modules)

Priority: **P0** demo slice (Phase 0), **P1** real MVP (Phase 1), **P2** expansion, **P3** later/scale. Full build order + phases in file 03. P0 ⊂ P1 ⊂ vision — no throwaway demo code paths where avoidable.

### M1 Workspace & Projects — home base

- P0: 1 sample workspace, 1 project, team member list (sample), owner/date.
- P1: create workspace in <2 min (name, members invite optional, project template: Feature launch / Fix / Experiment).
- P2: multiple projects, portfolio list, archive.
- Features: project home (status, next milestone, open unverified count), recent specs, search in project (Phase 2), templates gallery entry.

### M2 Capture — get truth in

- P0: paste note → auto source lines S1…; sample note button; second paste appends.
- P1: upload .md/.txt, paste call transcript, import feedback snippets (CSV), link sources manually.
- P2: meeting recorder/import (Granola/Zoom/Meet/Teams), Drive/Notion/Docs import, support ticket import, Figma link preview.
- Rule: every capture keeps origin label + timestamp + who pasted. No silent web scraping in demo.

### M3 Evidence Graph — why we believe it

- P0: source lines list, claim↔source links, Linked/Unverified/Confirmed tags, click highlight.
- P1: highlight spans in transcript, drag link claim↔span, evidence strength (quote / paraphrase / judgment), duplicate-source merge.
- P2: auto-theme clusters from many feedback items (with citations), sentiment/context chips, evidence coverage meter (% claims linked).
- Trust core. Moat seed: graph data improves Ask/agents.

### M4 Decide — pick and score

- P0: guide fields Problem/User/Evidence; score block optional (Impact 1–5, Effort 1–5, reason line).
- P1: options table (Option / For / Against / Score / Verdict), decision log entry, OKR/goal link field (plain: “Company goal it serves”).
- P2: weighted scoring views, scenario compare, kill/park list with revisit date.
- Anti-pattern guard: no auto-rank presented as truth. Show inputs; human owns verdict.

### M5 Spec Studio — write build-ready plan

- P0: guided spec auto-build from note+answers; bullets tagged; scope In/Out; Done-when (acceptance) list; owner/date.
- P1: templates (Feature PRD, One-pager, Experiment brief, Bug fix brief, Launch checklist); inline AI editor (select → shorten / clarify / add Done-when / flag vague); CPO critique panel (gaps, weak evidence, missing metric — checklist, not score worship); version history (semantic diff, restore).
- P2:prd sections library, personas/goals reuse, design link embed, localization tone variants, comment threads on claims.
- Coach Mode (P0/P1): 6 plain questions, progress, “why we ask” microcopy, skip→Unverified. Expert Mode (P2): full editor, shortcuts, template variables.

### M6 Roadmap & Plan — what next, in order

- P0: Now/Next/Later strip derived from specs (status field only).
- P1: timeline view (milestones, dates), dependencies flag (manual), capacity sanity hint (task count vs owners — advisory).
- P2: portfolio swimlanes, goal rollup, scenario序φοφοφοφο (what-if add/drop), share roadmap view link.
- Keep simple: small teams punished by Gantt complexity. Dates optional, order mandatory.

### M7 Tasks & Delivery — owned next steps

- P0: tasks auto-split from spec claims; owner dropdown, due date, claim link chip, done checkbox.
- P1: push to Linear/Jira/Asana/Trello/ClickUp (one-click, mapping preview, id returned, deep link); two-way status sync (Phase 2); CSV export.
- P2: cycles/sprint-lite board (To do/Doing/Done only), blocker flag, workload view.
- Rule: tracker push carries claim link + source id. Drift check: if tracker title edited, spec stays master; show divergence warning (P2).

### M8 Audience Views — no rewrite

- P0: Deck (5 slides), Team update doc, Eng handoff checklist — all render from spec object.
- P1: view builder (audience presets: Exec, Team, Eng, Customer, Investor; each picks sections/word budget); PPTX/PDF export of deck view; shareable read-only view link (no login for viewer); print styles.
- P2: custom slide templates/branding (logo/colors), customer-facing portal page, scheduled update digest draft (agent, human sends).
- Hero tech: views = functions of spec object. Edit spec → views rerender. Export labelled snapshot with source link + generated time.

### M9 Ask — grounded Q&A over workspace

- P0: none on stage (defer; tags+click = trust demo). Or single canned cited answer if build slack.
- P1: Ask box: “Why did we cut X?” / “What did users say about Y?” Answer with citations to sources/claims/decisions. No citation → “Not in workspace” refusal.
- P2: Ask across projects (permission-scoped), engineer Ask (HiFred parity), suggested questions.
- Guardrail: retrieval-only honesty. Never invent workspace facts.

### M10 Track & Learn — did it work?

- P0: success metric field + review date in spec/deck.
- P1: review prompt queue (metric due), outcome note link (result + learning), decision log review.
- P2: metric connect (Amplitude/Mixpanel/Sheets paste; Phase 3 API), before/after chart embed, experiment readout template.
- Learning loop closes chain J8. Without it, roadmap amnesia persists.

### M11 Automations & Agents — background help, human gate

- P0: none auto. Template generation only.
- P1: weekly update draft from status changes; stale-view flag; unverified-claims reminder; meeting recap→source lines (human approves links).
- P2: background agents: “spec changed, deck outdated,” “new feedback theme needs decision,” “task overdue vs milestone.” All propose, user approves. Audit log.
- Cursor parity later: trigger recipes (“When spec Ready → create tasks”), approval queue.

### M12 Admin, Trust & Safety — safe to adopt

- P0: local-only demo notice; sample labelled; keyboard access; tag text+icon not color-only.
- P1: accounts (email), workspace roles (Owner/Editor/Viewer), delete/export all data, paste privacy notice.
- P2: SSO, audit log (who confirmed what), retention controls, domain allowlist for integrations.
- P3: enterprise: SCIM, data residency, DPA. (Do not build for demo.)

Templates/content moat (cross-module):

- P1: 10 battle-tested templates by feature type + industry variants (SaaS, consumer, internal tool).
- P2: template variables, team custom templates, public gallery (post-traction).

## 4. AI layer rules (all modules)

1. Drafts propose; humans confirm. Unverified default.
2. Every generated claim carries source ids or Unverified. Metrics/dates/quotes never invented.
3. Inline actions scoped: rewrite selection, never whole workspace silently.
4. Critique = checklist with evidence prompts. No quality score as truth; if score shown, show inputs.
5. Offline/template path must equal demo path quality bar. LLM optional polish, logged model/prompt version in dev (Phase 1+).

## 5. What we deliberately do NOT copy

- Per-seat AI credit meters as hero pricing (vision G6).
- Eng-tracker complexity (cycles, triage queues) in lead home.
- Blank workspace admin burden.
- Export-as-truth workflow (copies become stale masters).
- Chat-first blank box as product. Chat/Ask is module M9, grounded, secondary.

## 6. Feature → pain trace (why each exists)

| Pain (Empathize)              | Modules that kill it                          |
| ----------------------------- | --------------------------------------------- |
| P1 fragmentation/why lost     | M1, M3, M5, M8, decision log M4/M10           |
| P2 evidence unused            | M3, M4, M9, M10                               |
| P3 rewrite per audience       | M8, M6                                        |
| P4 no time strategy/customers | M11 drafts/alerts, coach speed M5, capture M2 |
| P5 weak prioritization        | M4 scoring/options                            |
| P6 no-PM craft gap            | Coach M5, templates M5, Ask M9                |
| P7 AI trust                   | M3 tags, AI rules §4, M12 audit               |
| P8 setup/cost                 | G1/G6/G7, M1 defaults, paste-first M2         |

Next file: build phases, architecture sketch, pricing/moat, validation gates.

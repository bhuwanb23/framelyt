# Define — Jobs, Journey, Scope, MVP Loop

Plain words:

- Job (JTBD) = progress user wants: “When… I want… so I can…”
- MVP loop = smallest flow that shows full value. Build only this for demo.
- Spec object = one structured record in code. All views render from it. Single source of truth.

Companion: `01-point-of-view.md` (POV, HMW, persona). Evidence: `../01-empathize/cursor-for-pm-end-to-end.md`.

---

## 1. Jobs-to-be-done (ranked by pain strength)

| Rank | When…                              | I want…                                        | So I can…                         | Pain     |
| ---- | ---------------------------------- | ---------------------------------------------- | --------------------------------- | -------- |
| J1   | I have messy notes from calls/chat | a build-ready spec with scope-out + done tests | stop rewriting and clarify later  | P1,P3,P6 |
| J2   | I must update lead/investors/team  | deck + update from same spec                   | send without rebuild; never stale | P3       |
| J3   | I assign work                      | tasks with owner/date linked to spec lines     | see why each task exists          | P1,P5    |
| J4   | Asked weeks later “why this?”      | click claim → source note/quote                | defend choice without search      | P1,P2    |
| J5   | AI drafts for me                   | flags on unsourced claims                      | trust/send without fear           | P7       |
| J6   | Starting cold, no PM               | guided questions in plain words                | get craft right first time        | P6,P8    |
| J7   | Choosing roadmap items             | explicit score + reason kept                   | cut scope fairly                  | P5       |

Demo covers J1–J6 visibly. J7 appears as one score/reason block in spec (guided field), not a full prioritization engine. Full J7 = roadmap suite = out.

## 2. End-to-end journey (target experience, ~5 min real use, 90 sec demo)

Sample team (fictional, labelled Sample): “StudyLoop,” 5 people, no PM. Lead = Maya.

| Step                | User does                                                                                                 | System shows                                                                    | Linked proof                                       |
| ------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------- |
| 0 Open              | Judgment opens link cold                                                                                  | Sample workspace loaded. No login. Big button: “Start from a note”              | Zero setup visible                                 |
| 1 Paste             | Pastes messy note (or uses Sample note)                                                                   | Sources panel lists note lines S1–S6                                            | Evidence base visible                              |
| 2 Guide             | Answers/fixes 6 guided fields: Problem / User / Evidence / In scope / Out of scope / Success + owner/date | Live spec builds. Plain labels, help line under each                            | Craft hidden highest-value gate. No PM jargon wall |
| 3 Check trust       | Reads spec bullets                                                                                        | Each bullet: Linked (S#) or Unverified amber. One invented-looking line flagged | User edits one unverified line + clicks confirm    |
| 4 Tasks             | Reviews auto-split tasks                                                                                  | Task rows: title, owner dropdown, due, linked spec line #. Accept/edit          | Tasks = spec lines, not free text copy             |
| 5 Views             | Tabs: Spec / Deck (5 slides) / Team update / Eng handoff                                                  | All render from same object. Deck clean, text-large                             | Audience cuts correct                              |
| 6 Linked edit (wow) | Edits success metric in Spec                                                                              | Deck slide 1 + Team update metric line change instantly                         | Single-source proof. Judge cannot miss             |
| 7 Export            | Copy markdown / print deck                                                                                | Text export labelled “copy — live source stays here”                            | Honest limit stated                                |

Failure path (must handle): empty/thin note → system asks guide questions, marks gaps Unverified, never invents metrics/dates/quotes. Offline with sample works fully.

## 3. MVP loop (build contract for Ideate/Prototype)

**One loop only:** Note (+source lines) → Guided spec (tagged claims) → Tasks (owned, linked) → Audience views (deck/update/handoff) → Linked edit → Copy export.

Screens (max 5 views, one page app with tabs):

1. **Home/Workspace:** sample team header, project selector (1 project only), Start buttons: Use sample note / Paste own note.
2. **Spec builder:** left sources, center guided fields + generated spec bullets with tags, right completeness (fields done, unverified count).
3. **Tasks:** table from spec. Owner/date editable. Linked line chip per row.
4. **Deck:** 5 slide cards (Problem, Evidence, Plan+tasks summary, Scope in/out, Metric+ask/date). Large type. Print-friendly.
5. **Update/Handoff toggle:** team update paragraph + eng acceptance checklist from same object. (Can merge into Deck tabs to save build time — Ideate pick.)

State: single spec object (JSON in browser local storage). Views = pure renders. Generation = templates/rules from user text + guide answers. LLM optional, behind offline fallback; demo recorded on fallback path to be safe.

## 4. Scope fence

### In scope (demo must-have)

- Cold open, no login, sample small-team data preloaded + paste-own-note.
- 6-field guided fix-up (Problem, User, Evidence link, In, Out, Success metric, Owner/date — count as one block).
- Spec bullets with Linked/Unverified tags + source click-highlight.
- Task split with owner/date fields + spec-line links.
- Deck (5 views) + Team update + Eng handoff from same object.
- Linked edit propagation (spec edit → deck/update/tasks refresh).
- Copy-markdown export + honest “live source” note.
- Test log page/section in submission (timed tasks, quotes with permission).

### In scope if time (nice, cut first)

- Paste second note appends sources.
- Score block (Impact/Effort 1–5 + reason) feeding one-line priority note.
- Slide thumbnail strip / keyboard deck nav.
- Local save/restore across refresh.

### Out of scope (explicit refusals — say so in Devpost)

- Accounts, teams/permissions, realtime collab, comments/mentions.
- Live Notion/Linear/Jira/Drive/Slack sync, Figma import, analytics ingest.
- Real PPTX engine (deck = screen/print views + copy text).
- Roadmap portfolio/Gantt, backlog ranking engine, research repository.
- Chat agent, meeting bot, generic AI writer as hero.
- Detector/AI-score, auto-send to investors/team.
- Mobile app, offline sync conflicts, billing.

Rationale: each out item is a rival’s strength or a day-eater. Demo wins on chain+trust for no-PM lead, not breadth.

## 5. Data model (Define-level, no code yet)

Spec object fields:

- project, teamName (sample labelled), owner, dueDate.
- sources: [{id S1.., text, origin label: Call note / Paste / Sample}].
- guide: {problem, user, evidenceIds[], inScope[], outScope[], successMetric, metricSourceId or null}.
- claims: [{id C1.., text, sourceIds[], status: linked|unverified|confirmed}].
- tasks: [{id T1.., text, claimId, owner, due, done}].
- score (optional): {impact, effort, reason}.

Rules:

- Claim with no sourceId and metricSourceId null = Unverified until human confirms (status confirmed, audit line kept).
- Views never store edited copies. Render only.
- Sample data every datum labelled Sample in UI corner. No fake real-customer quotes presented as real.
- Dates/metrics never auto-invented. Empty shows “To confirm.”

## 6. Content and tone rules

- Plain labels first, PM term in brackets only where helpful: “Done when (acceptance).”
- Deck slides: max ~25 words/slide body. Big metric/date. No chart junk without data.
- Empty states teach: “Paste a call note, or fix these 3 fields.”
- Errors plain: “No source linked. Add note line or confirm as your judgment.”

## 7. Dependencies and assumptions (test or kill)

| #                                                      | Assumption                                  | If false                      | Test |
| ------------------------------------------------------ | ------------------------------------------- | ----------------------------- | ---- |
| A1 Lead hates rewrite/stale deck enough to switch flow | Stay in ChatGPT+Slides                      | Timed rebuild + interview §03 |
| A2 Linked edit is wow, not invisible plumbing          | Hero becomes guided spec trust              | 5-sec test with judges/peers  |
| A3 Paste-in beats integration need day one             | Add manual import only; live sync post-hack | Interview probe               |
| A4 Template generation feels smart enough              | Add optional LLM polish, keep tags          | Cold demo muted               |
| A5 HiFred gap exists (setup/price/depth)               | Reposition to tags+no-PM guide or stop      | Hands-check §03               |

## 8. Acceptance for Define exit

Define is done when: POV locked (file 01), jobs ranked, journey + MVP loop + scope fence + data rules written (this file), metrics/falsify/gates written (file 03), README updated, user confirms move to Ideate. Build still gated.

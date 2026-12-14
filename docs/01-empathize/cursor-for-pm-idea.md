# Empathize Note — Cursor for Product Managers (User Idea, Dec 14)

> **Deep research done Dec 14. See `cursor-for-pm-deep-research.md` for evidence, rivals, verdict: CONDITIONAL GO for narrow wedge only; NO-GO for everything-app clone. This note below is the first-pass idea record.**

**Status: Idea only. Empathize phase. No Define choice. No build yet.**
**User:** Small team (no full-time PM implied by pick; confirm in interviews).
**Core idea in user's words (paraphrased):** Cursor is for developers. Make a Cursor for product managers. One proper space to manage team, tasks, work, specs, PPTs, docs, and everything.

## What "Cursor for PMs" must mean (plain words)

- Cursor for coders = one editor + AI helper inside the work. Code, files, and chat sit together.
- Cursor for PMs = one workspace + AI helper inside the work. Specs, tasks, roadmap, docs, decks, notes, and feedback sit together.
- Difference from a folder of tools: AI knows the whole workspace context. It can turn one input into many outputs.

Example flow to test (hypothesis, not a spec):

1. Paste meeting notes / rough idea.
2. AI drafts spec (PRD) in team template.
3. Same workspace breaks spec into tasks with owners.
4. Same workspace makes update deck / status doc from the same spec.
5. Team comments in one place. Decisions stay linked to spec and tasks.

## Rival check (first pass, Dec 14 — verify before any claim)

### Direct "Cursor for PMs" claimants

| Product                                       | Claim found                               | What it covers                                                                                         | Gap / risk for us                                                                                            |
| --------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| HiFred (hifred.ai)                            | "Like Cursor, for PMs"                    | Discovery → spec → eng handoff; briefs, plans, updates; reads interviews/tickets/NPS/analytics/designs | Closest direct rival. Must check demo depth, pricing, users. Do not copy name/claim.                         |
| Cursor for Product Managers (GitHub, jinjin1) | Use Cursor IDE itself as PM copilot       | PRD/one-pager/design brief/prototype skills, tasks, in repo files                                      | Workflow template, not a product for non-tech small teams. Shows idea is known.                              |
| ChatPRD                                       | AI PM for whole team, idea → shipped spec | PRD from notes/transcripts, pulls Notion/Linear/Drive, templates, exports                              | Strong on docs. Says 250k+ PMs, 1M+ docs (vendor claim — unverified). Prototype/handoff beyond docs unclear. |
| 1Brain, Praxiom AI, Idam AI, ProdPad CoPilot  | AI-native PM workspace / agents           | Evidence-linked specs, discovery chain, roadmaps, tickets                                              | Crowded. Each claims end-to-end. Need sharp wedge, not "everything app."                                     |

### Big all-in-one tools (small-team alternatives)

- **Notion:** docs/wikis/databases/roadmap templates; AI needs Business $20/member/mo (Dec 2026 checks). Flexible but setup-heavy.
- **ClickUp:** tasks/docs/chat/whiteboards/roadmaps in one; free plan open; AI via Brain add-on/plan rules. Powerful, needs config.
- **Linear:** fast issue tracking + triage AI; Business ~$16/user. Eng-heavy; docs/decks weak.
- **Productboard:** feedback → themes → roadmap/specs; Spark AI; Free 1 maker. Feedback-led, not general workspace.
- **Aha! Roadmaps:** strategy/roadmap depth; Premium ~$59/user/mo. Heavy for small team.
- Sources: vendor/compare pages checked Dec 2026 in search results (see `05-sources.md` additions). Prices are time-sensitive. Recheck before quoting.

### Finding (Hypothesis)

"PM workspace with AI" is **not empty**. Generic claim will score low on Originality.
Possible wedge for small teams (to test, not chosen):

- Zero-setup template space: spec + linked tasks + auto deck/update in one click, no Notion/ClickUp configuration.
- One input → all outputs stay linked (note → spec → tickets → deck). Rivals often stop at spec or at tracking.
- For teams with no PM: guided questions (like Cursor skills) so founder/lead gets a shippable spec without PM expertise.
  All three need interview proof. Rivals may already demo them.

## Empathize questions to answer before Define

1. For a named small team: where do spec, tasks, deck, decisions live today? Count tools (like student 6–15 tools finding — test if PM work mirrors it).
2. Last time a spec became tickets and a deck: how many rewrites? Where did context get lost?
3. What does "proper space" mean to them: fewer logins? one source of truth? AI drafts? templates?
4. Would they trust AI drafts from their notes? What proof/citations do they need?
5. Who creates PPTs/updates and how long does it take? (Vendor claim "60% of PM week writing specs..." on HiFred is marketing — do not quote as research.)

## Interview targets (new Empathize track, parallel to student track — user must confirm priority)

- 2 small-team leads/founders doing PM work without a PM title.
- 2 working PMs in small teams (3–10 people).
- 1 designer/engineer who receives specs (handoff pain).

## Relation to existing Empathize work

- This is a **second possible direction**, not a replacement decision. Student fragmentation/doubt/guilt evidence in `summary.md` stays valid.
- Common thread if both tracks continue: fragmentation across tools + rewriting same content for different audiences. Define (when released) must pick ONE user before any build.
- Do not merge student tool + PM tool into one product. Judges score focused Execution.

## Next step gate

Stay in Empathize. Next useful work: 3–5 short PM/small-team interviews + watch them rebuild one spec/deck by hand. Then update this note with real quotes (permission log format in `04-interview-guide.md`).

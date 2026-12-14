# End-to-End Empathize — Cursor for PMs for Small Teams

**Status: Empathize only. Phase has NOT moved.**
**Use:** This file closes desk Empathize for the PM idea. It maps competitors, pains, causes, impacts, ideas, and risks. Define starts only after user confirms at the gate in §9.
**Companions:** `cursor-for-pm-idea.md` (first note), `cursor-for-pm-deep-research.md` (verdict round), `05-sources.md` (URLs).

Plain words:

- PM = product manager. Person who decides what to build and why.
- Spec / PRD = written plan for a feature. What, why, for whom, done when.
- Roadmap = list of what comes next, in order.
- Deck = slides for leaders or team. PPT/Slides.
- Small team here = about 3–10 people. Often no full-time PM. Founder or lead does PM work.

---

## 1. The job, end to end (what “Cursor for PMs” would touch)

Product work has 8 jobs. A real workspace must support the chain, not one box.

| #   | Job                                      | Output                               | Who feels pain most   |
| --- | ---------------------------------------- | ------------------------------------ | --------------------- |
| 1   | Discover — hear users, market, support   | Notes pitched as evidence            | Founder/lead, PM      |
| 2   | Decide — pick problem, score options     | Choice + reason kept                 | Whole team            |
| 3   | Specify — write build-ready plan         | Spec/PRD with scope out + done tests | PM/founder, engineers |
| 4   | Plan — sequence work, owners, dates      | Roadmap + tasks                      | Lead, engineers       |
| 5   | Align — show same truth to each audience | Deck, update doc, handoff list       | PM/founder (rewrites) |
| 6   | Track — status, blockers, changes        | Live status, change log              | Lead                  |
| 7   | Ship — handoff to build tools            | Tickets in tracker                   | Engineers             |
| 8   | Learn — did it work?                     | Metric review linked to choice       | PM/founder            |

Cursor analogy (helps judges, use with care):

- Coders get editor + AI helper in one space. Files stay linked.
- PM pain is the mirror: same decision must be re-typed for spec, tracker, and deck. Links break. Why gets lost.
- So value is **one source → many linked outputs**, not “AI writes text.”

## 2. Competitor map by job (Dec 2026 checks; recheck prices before quoting)

Price key: lists from vendor/compare pages checked Sep–Dec 2026. Yearly billing often cheaper. “Free” often tiny.

### 2.1 Direct claimants — closest collision

| Product                                    | Jobs claimed                                                                                | Best at                                               | Price signal                                        | Weakness / check needed                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **HiFred** hifred.ai                       | 1–3, 5–7: discovery → spec → handoff + updates. Learns context. Engineers ask spec Qs 24/7. | Full-chain story. Exact “Like Cursor, for PMs” claim. | **Unknown** in search (early access; no card demo). | Hands-on depth unverified by us. User count unknown. 60% week claim is marketing (Weak). **Must run live demo before claiming gap.** |
| **Cursor** cursor.com/for/product-managers | 1,3,7 via Jira/Notion/Figma/Linear/Slack + automations                                      | Distribution. PMs prototype in code editor.           | Pro ~$20/mo per PM guides.                          | Editor home is wrong for non-tech leads. MCP setup + disconnect pain reported.                                                       |
| **GitHub template** jinjin1/Cursor-for-PMs | 2–4 skills in Cursor repo files                                                             | Shows skill pattern (/create-prd etc.)                | Free DIY                                            | For technical PMs only. Not a team product.                                                                                          |

### 2.2 Spec writers — docs-first rivals

| Product                               | Jobs                  | Best at                                                                                                                     | Price signal                                                                                            | Gap                                                                                                                          |
| ------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **ChatPRD**                           | 2–3 (+ export to 4/7) | Rough idea/note → templated PRD + CPO-style critique. Pulls Notion/Linear/Drive. Push to Linear/Jira/Notion. MCP to Cursor. | Free 3 chats. Pro ~$15/mo yearly ($19 monthly). Teams ~$29/seat yearly. Vendor scale claims unverified. | Docs-first, not delivery tracker. Duplicate-truth risk. Confident tone can hide weak evidence. Needs paid plan for real use. |
| **1Brain / Praxiom / Idam / ProdPad** | 1–5,7 claims vary     | Evidence-linked specs, discovery chains, agents                                                                             | Demo/quote common                                                                                       | Crowded claims. Hands-on check needed. Small-team deck chain unclear.                                                        |

### 2.3 Workspace + trackers — buy/setup rivals

| Product                                         | Jobs                | Best at                                          | Price signal                                             | Gap for no-PM small team                                                                |
| ----------------------------------------------- | ------------------- | ------------------------------------------------ | -------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Notion (+AI)**                                | 3,5,6 docs/notes    | One flexible hub if team builds system           | Business ~$20/member/mo incl. AI                         | Setup burden. Free limits. AI credits/meters vary by source.                            |
| **ClickUp (+Brain)**                            | 4,6 + docs/chat     | All-in-one tasks/docs/roadmaps                   | Core ~$9/user yearly; AI gates vary                      | Config-heavy to feel simple.                                                            |
| **Linear**                                      | 4,6,7 (+docs)       | Fast tracker, triage AI, scoped issues           | Basic ~$10/user yearly; Business ~$16                    | Docs/decks weak. Eng home.                                                              |
| **Jira Product Discovery (+Rovo)**              | 1,2,4,7             | Idea → epic in Jira world                        | ~$10/creator/mo; Rovo higher tiers                       | Jira-centric. Heavy for tiny teams.                                                     |
| **Productboard (Spark AI)**                     | 1,2,4 + spec drafts | Feedback → themes → roadmap/specs with citations | Free 1 maker; Plus ~$19/maker yearly; AI credits metered | Feedback-led teams. Maker pricing. Heavy general workspace.                             |
| **Aha! / ProductPlan / airfocus / Coda / Miro** | 2,4,5,6             | Formal roadmaps, live views, synced decks        | Aha ~$59/user. Others vary.                              | Price/process weight for 3–10 people.                                                   |
| **Dovetail / Enterpret / Canny etc.**           | 1                   | Research/feedback synthesis at scale             | Freemium to enterprise                                   | Single-job. No spec→deck chain.                                                         |
| **General AI (ChatGPT/Claude/Granola)**         | 1–3,5 drafts        | Brainstorm, long-doc synthesis, meeting notes    | ~$17–20/mo tiers; Granola ~$14/user                      | Blank-box start. No linked tasks/deck truth. Re-brief each session (1Brain pain claim). |

### 2.4 Competitor lessons (Hypothesis → test in Define)

1. **Single-job tools win trust, lose chain.** ChatPRD reviews praise focus, note it will not track work after. Linear owners praise tracking, not decks.
2. **All-in-one wins only after setup.** Notion/ClickUp power needs admin time small teams lack. Zero-setup is a real wedge _if_ demo proves it.
3. **AI is now table stakes + metered.** Credits/seats gate value (Productboard, Notion, ClickUp Brain). Free hackathon demo must not depend on paid credits.
4. **Exports create duplicate truth.** Push-to-tracker helps, but edited copies drift (ChatPRD risk, Atlassian stale-page case). Linked views beat exported copies.
5. **No verified free end-to-end winner for no-PM teams found in desk search.** HiFred claims it; proof pending hands-on. Do not state “no competitor” in submission. State user + chain + evidence tags.

## 3. Pain points tree — symptom → cause → impact

Strength: **S** strong multi-source, **M** medium convergent, **W** weak/vendor-only. Vendor % savings/dec mins are W unless named sample given.

### P1. Work lives in many tools. Why gets lost. — **S**

- Symptom: spec in Drive, tasks in Linear/Jira, deck in Slides, notes in chat. Search eats time.
- Causes: role blur + tool per job + audience formats (§1). Figma 2025: teams juggle avg **7.6 tool categories**; **71%** use more tools due to role shifts. SPM 2026: **40%** strategy/discovery/roadmap/launch across tools, only **22.5%** in one system.
- Impacts: narrative breaks — why behind choice invisible months later (SPM). Decisions look episodic. Re-litigation, stale decks, trust fall. Miro/Forrester via Miro: switching causes friction for **71%** of cross-functional leaders; most AI boosts solo speed, not team direction.

### P2. Evidence logged, not used. — **S**

- Symptom: feedback stored, roadmap still gut-feel.
- Causes: no link from insight → choice → spec claim; time poverty; exec override pressure.
- Impacts: Atlassian State of Product 2027 search result: **77%** log feedback formally, **64%** say not consistently used; <half connect decisions to evidence consistently; only **4%** trace every roadmap decision to feedback/evidence. **77%** say exec gut sometimes overrides data. Treat as report evidence; check PDF sample before poster quote. Risk: build wrong thing fast.

### P3. Rewriting same truth per audience. — **S mechanism, M numbers**

- Symptom: exec deck, eng handoff, sales note, customer update — same facts, four formats, stale by send time.
- Causes: static docs/decks + different audience needs + no live source.
- Impacts: hours lost, contradictions, ping loops (Atlassian case April 2026). Vendor time claims (50% less roadmapping, 10 hrs/week saved) are single-case W. Mechanism corroborated by SPM fragmentation + Figma tool dilution.

### P4. No time for strategy, customers, metrics. — **S**

- Symptom: urgent tickets/escalations crowd out discovery and review.
- Causes: capacity limits (**49.2%** SPM), shifting short-term priorities (**47.5%**), sales escalations, revenue pressure. Product Focus 2026: **71%** lack customer/market time; **60%** disrupted by unplanned work; only **25%** mostly strategic.
- Impacts: **49%** teams lack time for planning/roadmap + data/metrics (State of Product 2026). Half “flying blind” per report framing. AI drafting gains (69% frequent AI use) do not reliably become outcomes (Product Focus 97% vs 64% gap).

### P5. Prioritization is judgment without a shared system. — **S**

- Symptom: loudest voice / sales pressure wins; criteria shift weekly.
- Causes: no explicit scoring; OKR link weak. SPM: customer impact 58.2%, business value 48.8% claimed, but OKR-based priority only **26.6%**, formal scoring **13.5%**. Most PM time on prioritization is 6–25% (66.9%), spread thin.
- Impacts: thrash, overload, unbalanced sprints. Startup roadmapping studies: classic roadmaps fail early under variable/urgent conditions; reliable+simple is the unsolved ask.

### P6. Role blur, no owner for product craft. — **M/S**

- Symptom: founder/lead/engineer does PM at night. Spec quality varies. Founder-as-PM is normal early (startup grounded theory 2024; Kyte no-PM case; PostHog product-engineer model).
- Causes: small size, speed, cost. Hiring PM too early can hurt (First Round: early inputs = founder hypothesis + customer opinion).
- Impacts: skipped discovery, weak scope cuts, handoff confusion. Kyte year one: Kanban + limited prioritization, no sprints — learned push/pull late. Balsamiq: founder whiteboard list until ~20 staff, then quarterly summit. Improvised systems work, then break at growth.

### P7. AI drafts fast, trust low. — **S risk**

- Symptom: polished spec, invented metrics/dates, vague filler (“improve UX” for whom?).
- Causes: blurry input → fluent invention; no source link; demo-cherry-picking.
- Impacts: rework, credibility loss, duplicate truths (Atlassian quality guide; ChatPRD reviews). Connector sprawl exposes sensitive data; MCP disconnects force re-auth (Builder/Cursor guides).
- Note: general AI is already in workflow (Product Focus 69% frequent). Rival is “good-enough prompting,” not nothing.

### P8. Setup + per-seat/credit cost blocks small teams. — **M**

- Symptom: Notion/ClickUp/Aha/Productboard need admin, templates, paid AI tiers.
- Causes: workspace flexibility tax; maker/seat/credit pricing (§2).
- Impacts: teams stay on sheets/chat/slides (Bridge for Billions: $0 Trello roadmap, 2 hrs backlog clean, workshops). Cheap incumbents (Trello/Sheets) are stealth rivals. Demo must beat “free + familiar” on time, not features.

## 4. Causes map (why pains persist)

1. **Many jobs, many best-of-breed tools.** Each job bought a tool. Chain links never got bought.
2. **Audiences need different cuts.** Live source + views pattern exists, but setup/price blocks tiny teams.
3. **Time poverty + urgent pressure.** Discovery/evidence lose to escalations (SPM capacity/shifting priorities).
4. **No-PM staffing.** Craft knowledge (spec structure, scoring, handoff) missing; founder time scarce.
5. **AI without provenance.** Speed up, evidence down. Trust tax cancels gains.
6. **Growth transitions.** Whiteboard → summit → tooling. Systems break at ~10–20 people (Balsamiq/PostHog/Kyte patterns).

## 5. Impacts if unsolved (user + business)

- **Slower decisions, more rework:** alignment takes months at scale (Product Excellence vendor survey — directional); small teams pay in rewrite loops + sprint thrash.
- **Wrong builds:** evidence not traced (P2) + gut override (77% sometimes) → features ship flat (Miro misalignment symptoms: rework, repeat clarifies, on-time but unused).
- **Trust erosion:** stale deck → stakeholders stop believing docs → ping PM again → more rewrite (Atlassian trap).
- **Learning loss:** no metric review time (49%) → same mistakes repeat; economic why forgotten by quarter review (SPM).
- **Cost:** duplicate tools + AI credits/seats; consolidation pressure rising (ProductPlan 46%→59%).

## 6. Small-team journey (composite Hypothesis — validate in interviews)

Founder/lead, 6 people, no PM. Week of one feature:

- **Mon:** Customer calls. Notes in chat + doc. Feedback logged somewhere.
- **Tue:** Lead writes rough spec in Google Doc at night. Scope vague. No scoring sheet.
- **Wed:** Eng asks 5 clarifies in tracker comments. Lead rewrites doc. Two versions drift.
- **Thu:** Investor/lead wants deck. Lead rebuilds roadmap in Slides. Dates already stale.
- **Fri:** Tickets created by copy-paste. No link back to customer quote. Why lost.
- **Next month:** “Why did we build this?” Search begins. Gut + memory answer.

Breaking points to probe: note→spec, spec→tickets, spec→deck, decision→why recall. One chain tool must fix at least two breaks to feel valuable.

## 7. Idea variants scored (Empathize only — Define picks, not here)

Score 1–5: Evidence fit (pain strength), Crowding edge (5 = clear gap), 1-day demo (5 = safe), Trust safety (5 = low slop risk). Total /20. Hackathon criteria still govern later.

| Idea                            | What user sees                                                 | Ev  | Edge | Demo | Trust |  Total | Verdict                                                            |
| ------------------------------- | -------------------------------------------------------------- | --- | ---- | ---- | ----- | -----: | ------------------------------------------------------------------ |
| **A. One source, linked views** | Edit spec once → tasks, exec deck, team update update together | 5   | 3    | 4    | 4     | **16** | Lead wedge. HiFred claims it; proof = live linked edit.            |
| **B. No-PM guided spec**        | 6 questions → reviewable spec + scope-out + scoring            | 4   | 3    | 5    | 4     | **16** | Lead wedge. ChatPRD close; win on ending in tasks+deck.            |
| **C. Evidence tags**            | Each claim: Linked / Unverified. Click → source line           | 5   | 4    | 5    | 5     | **19** | Must-have layer. Cheap, visible, judge-friendly. Combine with A/B. |
| **D. Rewrite killer**           | Paste old deck/doc → audience cuts generated                   | 4   | 2    | 3    | 3     |     12 | Crowded (roadmap tools). Demo layout risk.                         |
| **E. Feedback → roadmap AI**    | Tickets/calls → themes → ranked roadmap                        | 4   | 2    | 3    | 3     |     12 | Productboard/Dovetail home turf. Credibility bar high.             |
| **F. Everything workspace**     | Docs+tasks+chat+decks+roadmap clone                            | 3   | 1    | 1    | 2     |      7 | **No-go.** Clone + sprawl.                                         |
| **G. Cursor skills pack**       | Templates/prompts inside Cursor/ChatGPT                        | 3   | 2    | 4    | 3     |     12 | Too thin as hackathon product. No workspace proof.                 |

**Recommended bundle for Define to judge (not a decision):** A + B + C as one 90-second chain (§8 of deep research). Single screen-1 wow: linked edit propagates to deck/tasks with evidence tags visible.

## 8. Build realities (Empathize must respect)

- **Do not build:** auth, billing, real-time collab, live Notion/Linear/Jira sync, PPTX perfection, analytics ingest. Each eats the demo.
- **Buildable core:** one spec object in browser storage; template/rules generation from pasted note + guided answers; tasks table; deck/update views rendered from same object; source tags; copy-markdown export. LLM optional only.
- **Data:** preloaded fictional small team (label sample). Real user paste second. No fabricated customer stats in sample without “sample” label.
- **Trust UI:** Unverified tag default for any line without source. Owner must confirm before “Ready” state.
- **Failure drills:** offline cold start, messy paste edge cases, linked-edit propagation, deck view legibility muted.

## 9. Gate to Define — user confirm required

Empathize desk work is complete enough to _ask_ for Define. It is **not** complete enough to build.

**Known:** pains P1–P8 with causes/impacts; rival map; wedge bundle A+B+C; risks/no-gos.
**Unknown (must label):**

- HiFred live depth/price/users (hands-check pending).
- Local small-team proof: zero interviews done by us. All voices are published/vendor.
- Whether deck polish or spec quality drives willingness to switch.
- Student-track vs PM-track final pick (user decision at gate).

**Proposed gate options for user:**

1. **Move to Define (PM track):** pick user (no-PM lead vs small-team PM), pick wedge screen-1, set falsify test. Interviews run inside Define validation or fast-track Empathize sprint first — user chooses order.
2. **Stay in Empathize:** run HiFred check + 3 team interviews + timed rebuild, then re-gate.
3. **Return to student track:** compare `summary.md` evidence vs this file, pick one track.

**No auto-move.** Await user words: “move to Define” or other.

## 10. Handoff questions for Define (if gate = yes)

1. One user sentence: “[Lead/founder with no PM] needs [linked spec→tasks/deck] because [rewrite/why-loss]…”
2. Screen-1 wow: linked edit, guided questions, or evidence tags? Pick one hero.
3. Falsify test: timed note→deck rebuild with 3 users. What minutes/quality bar kills idea?
4. Refusals: no detector-style scoring, no uncited claims shown as fact, no live integrations day one, no everything-clone.
5. Rival sentence for Devpost: “Unlike docs-only writers and setup-heavy workspaces, X demos [chain] in 90s for teams with no PM — evidence in [test log].” Must be true by demo day.

---

Updated sources in `05-sources.md`. Vendor savings claims marked Weak. Atlassian 2027 percentages: verify sample in PDF before submission poster use.

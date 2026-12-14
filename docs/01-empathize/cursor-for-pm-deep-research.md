# Deep Research — Cursor for Product Managers

**Status: Empathize only. Phase has NOT moved. No build approved.**
**Question:** Should we work on “Cursor for PMs” for small teams as our hackathon project?
**Short answer: CONDITIONAL GO — only as a narrow wedge demo, not as an all-in-one workspace clone.**
See §7 for verdict, §8 for the only demo shape worth building, §9 for no-go triggers.

Plain words:

- Cursor for coders = code editor + AI helper in one space.
- Cursor for PMs = one work space + AI helper for product work.
- Product work = specs, tasks, docs, decks, updates, decisions.

---

## 1. Method and honesty limits

- Desk research only. No team interviews yet. No rival hands-on demo run by us yet.
- Vendor pages and vendor surveys are labelled as such. Marketing numbers are Weak evidence.
- Prices checked in Dec 2026 search results. Recheck before quoting in submission.
- “Small team” means about 3–10 people, often with no full-time PM. Founder or lead does PM work. Confirm in fieldwork.

## 2. Pain evidence — is the problem real?

### 2.1 Fragmentation (Strong)

- **State of Product Management 2026** (survey report, Mar 2026): **40%** say strategy, discovery, roadmaps, and launch plans live across multiple tools with limited integration. Only **22.5%** have them in one primary system. Report names harm: reasoning behind an insight may not be visible months later at roadmap review. Traceability weakens, so judgment looks episodic, not cumulative.
- **ProductPlan State of Product 2024→2025:** tool consolidation rose **46% → 59%** Yes. Top drivers: standardize tools, budget, lack of visibility / data silos. Direction: teams know fragmentation hurts and try to consolidate, often for cost.
- **Figma Shifting Roles 2025** (Factworks/Fusion Hill; 51 interviews + survey n=1,199 across design/PM/dev/research/data/marketing): **71%** use more tools/software due to role shifts. **64%** identify with 2+ roles, over 1/3 span 3+ roles. Relevance: small-team members already wear PM hats; tool sprawl grows with role blur.
- General-worker context (do not present as PM-only): Lokalise tool-fatigue report Sep 2025: avg 33 tab/app switches/day, 17% switch 100+/day, avg 51 min/week lost, 22% lose 2+ hrs/week. Use only as background for switch cost.

### 2.2 No time for strategy or customers (Strong)

- **Product Focus Survey 2026/27** (Oct 2025–Jan 2026, n=677, 40 countries): **69%** PMs use AI frequently (up from 49%). **97% vs 64%** gap: many report AI productivity gains, fewer see better product outcomes. **71%** do not spend enough time with customers/market. **41%** role not clearly defined. Only **25%** spend most time on strategic work; **60%** frequently disrupted by unplanned activities.
- Secondary stats page (PLA, aggregating SPM 2026): **72.2%** spend ≤25% time on product strategy. Treat as derivative; prefer SPM/Product Focus primaries.
- **State of Product 2026** (Org Logic PDF): **49%** of product teams lack time for strategic planning/roadmap and for data/metrics work.
- Reading: AI already saves drafting time, but saved time does not reliably become customer/strategy time. A new drafting tool alone may not win. Workflow continuity is the sharper pain.

### 2.3 Rewriting the same content for each audience (Strong qualitative, Medium quantitative)

- SPM 2026 fragmentation section + VP quote: competing priorities and misalignment in how information flows block clear strategy communication.
- Atlassian Apr 2026 case (single PM, vivid mechanism): leadership, marketing, sales, legal each want the roadmap rewritten. Static page goes stale in days. Trust falls, people ping again. Fix shown: live source + audience views, stop rewriting.
- airfocus / ProductPlan / Coda vendor cases: same mechanism — slice roadmaps into decks/boards per audience; live views from one source beat rebuilds. Vendor success % (e.g. “50% less time”) is Weak; mechanism is credible and matches SPM.
- Weak numbers NOT to quote as fact: HiFred “60% of PM week writing specs” (marketing); UserJot “20 hrs/week on PowerPoint, 40–60% time” (vendor blog, thin method); PMO deck “4–6 hrs/week” (unpublished internal surveys). Use mechanism, invent no stat.
- **Empathic reading:** the expensive step is not writing once. It is re-writing, re-formatting, and losing the why. A linked source that emits spec + tasks + audience update without copies attacks the real cost.

### 2.4 Small teams without a PM (Medium, convergent)

- Grounded-theory study of PMs in software startups (2024): early stage, founder generally acts as PM. PM tasks span deciding features, creating specs, prioritizing, gathering/validating requirements, plus feedback and user understanding.
- Mind the Product case (2022, no full-time PMs year one): Kanban with limited prioritization worked poorly at first; push vs pull ticket choice mattered; low-barrier processes let everyone contribute to product work; continuous feedback pipeline had to be built deliberately.
- First Round / founder advice: day-zero inputs are founder hypotheses + customer opinions. Hiring full-time PM early can be counterproductive; decision quality under uncertainty is the job.
- PostHog model: no PM by default; engineers talk to users, decide build scope, see metrics. “Product engineer” blurs who owns specs/decks — docs still must exist for alignment.
- SPM 2026 prioritization detail: teams claim customer impact (58.2%) and business value (48.8%), but only **26.6%** tie priority to OKRs and **13.5%** use a formal scoring framework. Judgment by shifting context is normal. A guided, explicit scoring step fits small teams with no PM process.

### 2.5 Trust in AI output (Strong risk evidence)

- ChatPRD review warnings (2026): confident tone can hide weak evidence; polished PRD does not replace discovery, prioritization, tech review, approval; connector access can expose sensitive data; teams may keep drafts as duplicate truth after approved work moves elsewhere.
- Atlassian AI quality guide (Feb 2026): bad output costs time, credibility, delivery risk. Judge quality by trust + outcomes, not speed/usage alone. Do not trust 2 polished demos as real-world proof.
- Builder/Cursor PM guides: MCP (tool connectors) reliability inconsistent; frequent disconnects/re-auth; each integration needs separate config. Setup friction kills small-team adoption.
- Cursor official PM page (cursor.com/for/product-managers): Cursor now courts PMs directly — pull Jira requirements, Figma designs via plugins/MCP, automations for docs/triage. The editor itself is a rival surface.
- **Design rule:** every AI claim in spec/deck must link to a source line (note, feedback, ticket). No source = visible “unverified” tag. Never fabricate metrics, dates, or quotes.

## 3. Rival map — who already claims this?

### Tier 1 — Direct “Cursor for PMs” claimants

| Product                                             | Core claim                                                                                                                                                                | Strongest proof                                     | Weakness / open check                                                                                                                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HiFred** (hifred.ai)                              | “Like Cursor, for PMs.” Discovery → spec → handoff + updates. Learns context from tickets, Figma, research, chats, past decisions. Engineers can ask spec questions 24/7. | Exact name-match to our idea. Full-chain narrative. | Maturity unknown: early access, pricing not found in search, user count unknown, demo depth unverified by us. Marketing 60% stat is Weak. Must hands-check before claiming gap. |
| **Cursor itself** (cursor.com/for/product-managers) | PMs use Cursor with Jira/Notion/Figma/Linear/Slack plugins + automations.                                                                                                 | Distribution: PMs already in Cursor for prototypes. | Code-editor home is wrong for non-tech small teams. MCP setup burden. Plan is dev-priced ($20 Pro per guides).                                                                  |
| **GitHub template** jinjin1/Cursor-for-PMs          | Turn Cursor IDE into PM copilot with skills: /create-prd, one-pager, design brief, prototype, tasks.                                                                      | Shows demand + skill pattern.                       | DIY repo for technical PMs. Not a small-team product.                                                                                                                           |

### Tier 2 — AI spec writers (docs-first)

| Product                                       | Covers                                                                                                                                                                                 | Price signal (Dec 2026 sources)                                                                                                                                                         | Gap                                                                                                                                                                                                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ChatPRD**                                   | Notes/transcript → PRD in template; pulls Notion/Linear/Drive/Granola; scorecards, coaching, Projects; export to Linear/Notion; MCP to Cursor/Claude Code; prototypes beta via v0/etc. | Free 3 chats. Pro ~$15/mo yearly ($19 monthly). Teams ~$29/seat/mo yearly ($39 monthly). Vendor claims 250k+ PMs, 1M+ docs (unverified). Review scores 7.0–7.8/10 in secondary reviews. | Docs-first, “writing/coaching tool, not delivery platform” per MakerStack. No native UI output per one review. Duplicate-truth risk if approved work lives elsewhere. Free tier too small for sustained work. Layer over LLMs: power prompters may skip it. |
| **1Brain / Praxiom / Idam / ProdPad CoPilot** | Evidence-linked specs, discovery→PRD→tickets chains, persona/feedback agents, stakeholder Q&A.                                                                                         | Varies; enterprise/demo pricing common.                                                                                                                                                 | Crowded claims. Need hands-on check per vendor. Likely weak on zero-setup small-team deck output.                                                                                                                                                           |

### Tier 3 — Workspaces and roadmaps (setup-heavy incumbents)

- **Notion:** one hub for docs/roadmaps/notes; AI on Business $20/member/mo. Flexible, but small teams must design their system first.
- **ClickUp:** tasks/docs/chat/roadmaps; broad free plan; AI via Brain/plan gates. Needs configuration to feel simple.
- **Linear:** excellent tracking/triage AI; Business ~$16/user. Docs/decks are not its home.
- **Productboard:** feedback→insights→roadmap/specs; Spark AI with citations; Free 1 maker. Best for feedback-led teams, heavy for a 5-person general workspace.
- **Aha! ProductPlan/airfocus/Coda/Miro:** roadmap views, live dashboards, synced decks already solve parts of rewrite pain for paying teams.
- **Finding:** incumbents solve slices well. None found that demos, hands-on verified by us, the full zero-setup chain for a no-PM small team: rough note → cited spec → owner tasks → exec deck + team update, all linked, in minutes, free for demo. HiFred claims that chain. Verify HiFred live before asserting gap.

## 4. Opportunity — where a wedge can exist

Wedge candidates ranked by evidence fit (Hypotheses — interview-test before build):

1. **One source, many audience outputs, linked.** Edit spec once → tasks, status doc, and 5-slide deck update. Attacks §2.1 + §2.3 directly. Rivals claim it; proof must be a visible before/after rewrite saved.
2. **No-PM guided path.** 5–7 questions (problem, user, evidence, scope/out, success metric, owner/date) produce a reviewable spec. Attacks §2.4 + §2.2. Founder/lead friendly. ChatPRD coaching is close; ours must be faster and end in tasks+deck, not just doc score.
3. **Evidence tags on every claim.** Each spec bullet shows source or “unverified — PM to confirm.” Attacks §2.5. Builds trust judges can see. Cheap to build, strong demo beat.
4. **Zero setup, sample workspace preloaded.** Open → realistic small-team data → core loop in 90 seconds. Attacks ClickUp/Notion config pain + MCP friction.
5. **Not:** chat with files, generic AI writer, roadmap Gantt clone, Notion clone with sidebar AI. All read as wrappers/clones. Low Originality.

## 5. Risks (build + market)

- **Crowding risk (High):** HiFred says our exact tagline. ChatPRD has scale/reviews. Cursor courts PMs. Generic pitch dies on Originality.
- **Clone risk (High):** “Manage everything” in 1 day = half-working everything. Execution score collapses. Must cut to one chain.
- **Integration risk (High):** Real Notion/Linear/Jira/Drive connectors + auth + MCP in 1 day is a trap. Demo must work offline with preloaded sample + paste/import box. Live connectors are post-hackathon.
- **Deck risk (Medium-High):** Real PPT export/layout eats hours. Demo deck = clean in-app slide views + copy/export text. Promise only what records well.
- **AI quality risk (Medium-High):** Fluent invention destroys trust and judge faith. Rule-based/template generation from user input + visible citations is safer than live LLM dependence. If LLM used, offline scripted path must still demo.
- **Duplicate-truth risk (Medium):** If export is copy-paste text, users gain a second source. Demo must show linked views from one spec object, even in prototype.
- **Local proof risk (High until interviews):** All pain data is national/vendor. No small team has told _us_ this hurts. Empathize gate stands.

## 6. Hackathon fit (Devpost criteria, from `../00-hackathon/03-prizes-judges-criteria.md`)

| Criterion        | All-in-one clone                             | Narrow wedge (note→cited spec→tasks→deck)                                         |
| ---------------- | -------------------------------------------- | --------------------------------------------------------------------------------- |
| Execution        | 1–2: sprawl, broken flows                    | 4–5: one chain, preloaded, no login                                               |
| Originality      | 1–2: “Cursor for X” claimed by HiFred/Cursor | 3–4 if linked-output + evidence tags are screen-1 visible; 2 if generic AI writer |
| Value to users   | 2: vague “everyone manages everything”       | 4 for named small-team lead with no PM, if interviews confirm rewrite pain        |
| Demo + iteration | 1: no time left to test                      | 4 with 3 timed rebuild tasks + quote log (must run real tests)                    |

Compare parked student concepts in `../03-ideate/01-concepts-ranked.md` on equal terms _only when user releases phase_. This file does not pick between tracks. It only judges PM idea viability.

## 7. Verdict

**CONDITIONAL GO.**

- **Go** if we build the narrow wedge in §8, verify HiFred hands-on shows a real gap (setup, depth, price, or small-team fit), and 2+ real small-team users confirm rewrite/fragmentation pain in their own words.
- **No-go** as a broad “Cursor for PMs — manage team, tasks, specs, PPTs, docs, everything” workspace. That scope cannot finish, cannot demo cleanly, and collides head-on with funded rivals.
- **No-go** if interviews say small teams already live happily in Notion+Linear+Slides and only want a PRD drafter. Then ChatPRD wins and we should stop.
- **No-go** if the only edge is “we also have AI chat.”

My view, plain: the pain is real and well-evidenced (§2). The name is taken in spirit (§3). The win, if any, is a _zero-setup linked chain for teams with no PM_. That is buildable in a day as a demo. The everything-app is not.

## 8. The only demo shape worth building (if user later says build)

Name working title: keep neutral, e.g. “OneSource PM” — final name in Define, not here. Do not use “Cursor” trademark in product name.

**90-second core loop:**

1. **Input (15s):** Paste messy meeting note (preloaded sample + own paste). Show sources panel.
2. **Spec (30s):** Guided生成 spec with evidence tags per bullet (Linked / Unverified). User fixes one unverified line live.
3. **Tasks (20s):** Same spec breaks into tasks with owner + due fields. One-click accept.
4. **Audiences (25s):** Tabs/cards from same spec: Exec deck (5 slides), Team update (doc), Eng handoff (acceptance list). Edit spec line → deck + update change. That linked edit is the wow beat.

**Build defaults:** single-page web app, local data objects, template generation (LLM optional, never required), no auth, no live integrations, sample small-team workspace (“StudyLoop,” 5 people, no PM) preloaded. Export = copy markdown + print deck views. Log time saved vs manual rebuild in tests; never invent savings.

**Iteration story to earn:** V1 doc-only AI draft → testers: “extra doc to maintain” → V2 linked tasks/deck views. Claim only with interview/watch-test log rows.

## 9. No-go triggers and interview tests (Empathize exit gate)

Run before any build approval:

1. **HiFred 15-min hands-check:** run its demo. Log: setup minutes, input→spec→tasks→deck completeness, price. If it already does §8 flawlessly for free, pivot or stop. Do not assert gap unseen.
2. **3 small-team interviews (30 min each):** last spec→tasks→deck story. Count tools. Time last rewrite. Ask: “Show me where the why lives now.”
3. **Timed rebuild test:** give rough note, watch them produce spec+tasks+update in current tools vs way. Note minutes + context losses.
4. **Trust probe:** show one cited vs one uncited AI bullet. Ask which they would send to their team. Record verbatim (permission).

Stop / reshape if: pain is rare (<2 of 5 feel it strongly), HiFred/ChatPRD already satisfies, teams demand live integrations day one, or deck polish dominates spec/task value.

## 10. Handoff (questions only — Define not started)

1. User: no-PM small-team lead, working PM in small team, or product engineer? Pick one.
2. Wedge: linked audience outputs, guided no-PM spec, evidence tags — which is screen 1?
3. Proof: what timed task in Define test would falsify value?
4. Relation to student track: continue both in Empathize, or user picks one track before Define? This file does not decide.

---

Sources: see additions in `05-sources.md` (SPM 2026, Product Focus 2026, Figma 2025, ProductPlan 2024/2025, HiFred, ChatPRD + reviews, Cursor PM page/guides, startup PM studies, Atlassian rewrite/AI-quality pieces). Vendor marketing stats flagged Weak in §2.3 must not be quoted as research.

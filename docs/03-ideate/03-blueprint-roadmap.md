# Ideate — Product Blueprint, Architecture, Build Roadmap

Vision custodianship: full product in file 02 (12 modules). This file orders the build so we win the hackathon demo slice first, then expand to real world without rework. User direction: think big, take to next level. Order still matters: chain first, breadth second.

Plain words:

- Phase = batch of features shipped in order.
- Slice = Phase 0 demo. Small surface, full chain proof.
- Master = spec object. Single source all views render from.

---

## 1. Product blueprint (one picture in words)

```
CAPTURE (M2)        DECIDE (M4)         SPEC STUDIO (M5)
notes/calls  --->   options+score --->  guided spec, claims,
feedback, files     decision log        scope, done-when
      \                   |                   |
       \                  v                   v
        +---- EVIDENCE GRAPH (M3): claim <-> source, tags ----+
                                                          |
        ROADMAP (M6) <---- spec status/milestone            |
             |                                              |
             +--> TASKS (M7) --push--> tracker              |
             |         |                                    |
             +--> VIEWS (M8): deck / update / handoff <-----+
             |
        ASK (M9) answers from graph+decisions (cited)
             |
        LEARN (M10): metric vs claim, review queue
             |
        AGENTS (M11) watch all: stale? unverified? due? -> propose, human approves
        ADMIN (M12): roles, audit, export/delete
```

Loop closure: Learn feeds Decide next cycle. Decision log (M4/M10) is permanent memory.

## 2. Architecture sketch (real-world capable, demo-simple)

Keep stack boring and unified. Demo must run cold offline-ish; production adds services behind same objects.

| Layer        | Phase 0 (demo slice)                                             | Phase 1+ (real MVP)                                                                    | Later scale                                |
| ------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------ |
| Client       | Single-page web app, tabs: Spec/Tasks/Deck/Update. Local state   | Same app + accounts, multi-project                                                     | Realtime collab (CRDT), PWA/mobile web     |
| Data         | Spec object JSON in browser storage. Sources/claims/tasks arrays | Postgres: workspaces, projects, specs, sources, claims, tasks, decisions, views config | Search index, vector index for Ask/themes  |
| Generation   | Templates/rules from paste+guide answers. No API key needed      | LLM assist inline + critique, prompt/version logged, fallback templates                | Fine-tuned prompts per template; eval sets |
| Views        | Render functions deck/update/handoff; copy-markdown              | PPTX/PDF export, share links, branding                                                 | Customer portal, scheduled digests         |
| Integrations | None (paste + copy CSV-ready text)                               | One tracker push (Linear or Jira first by test), CSV import                            | Notion/Drive/Slack/Figma/metrics two-way   |
| Trust        | Tags, confirm action, audit line in state                        | Roles, audit log table, export/delete                                                  | SSO, retention, enterprise controls        |

Data contracts (from Define file 02, extended):

- Workspace {id, name, members[], plan}
- Project {id, workspaceId, name, template}
- Source {id, projectId, text, origin, author, createdAt}
- Claim {id, specId, text, sourceIds[], status linked|unverified|confirmed, confirmedBy/At}
- Spec {id, projectId, guide{problem,user,evidenceIds,in,out,metric,metricSourceId,owner,due}, score?, status draft|ready, version}
- Task {id, specId, claimId, text, ownerId, due, status, externalId?, externalUrl?}
- Decision {id, projectId, options[], verdict, reason, score, decidedBy/At, revisitAt}
- ViewConfig {specId, audience, sections[], exportSnapshot?}
- Audit {id, actor, action, targetId, at} — confirm/push/share events.

Invariants:

1. Views never persist edited copies. Export snapshot immutable + timestamp + spec version.
2. Claim without source ≠ Ready. Ready gate counts unverified (warn, allow owner override with audit).
3. Sample/demo data flagged `isSample` end-to-end; stripped/confirmed on real project create.

## 3. Phased roadmap (full vision, ordered by value/risk)

### Phase 0 — Hackathon winning slice (now, Concept A core)

Goal: judge cold demo ≤90 sec + falsify tests pass.

- M1: sample workspace/project. M2: paste+sample, source lines.
- M5: coach 6 fields, tagged spec, In/Out, Done-when, metric/owner/date.
- M3: tags + click highlight + confirm.
- M7: tasks split owner/due/link. M6 strip minimal (milestone/date in deck).
- M8: Deck 5 slides + Update + Handoff renders; linked edit; copy export.
- Test log built in (timed rebuild script in Strategy later).
  Exit: cold opens 5/5, muted linked-edit understood, kill bars checked (Define 03).

### Phase 1 — Real MVP (first real users, weeks)

Goal: a lead uses it for a real feature end-to-end weekly.

- Accounts, real workspace create, roles basic (M12 lite).
- Templates ×10, inline AI edit + critique checklist (M5), version history.
- Upload/imports lite (md/txt/transcript paste, CSV feedback) (M2).
- One tracker push with preview + deep links (M7). PPTX/PDF deck export + share view link (M8).
- Roadmap Now/Next/Later + milestones (M6 lite). Decision log v1 (M4).
- Ask v1 cited over single project (M9 lite) if evals pass; else defer.
  Exit: 5 teams complete ≥1 real spec→tasks→deck cycle; M1/M2/M5 metrics from Define re-measured in wild.

### Phase 2 — Chain deepening (months)

Goal: evidence graph becomes moat; stale-copy death.

- Multi-source import: Drive/Notion/Slack/Zoom/Meet, Figma links (M2).
- Highlights/themes, coverage meter (M3). Two-way tracker sync + drift alerts (M7).
- View builder presets + branding (M8). Agents v1: stale/unverified/due proposals (M11).
- Search, comments on claims, notifications (M5/M12).
  Exit: teams stop maintaining parallel deck/doc copies (self-report + drift alerts accepted rate).

### Phase 3 — Learn loop + intelligence

- Metric connect paste/API (Sheets/Amplitude/Mixpanel), review queue (M10 full).
- Ask across projects, engineer Ask mode (M9 full).
- Scenario roadmap, goal rollup (M6 full). Background agent recipes (M11 full).
- Experiment/readout templates.
  Exit: decisions traced claim→metric; repeat “why” questions answered by Ask with citations.

### Phase 4 — Scale & enterprise (only on demand)

- Portfolio, departments, SSO/SCIM, audit/retention, data residency (M12 full).
- Public template gallery, partnerships, API/webhooks for builders.
  Gate: enterprise features on paid demand, never before Phase 1 retention signals.

Sequencing rule: never build Phase n+1 module before Phase n chain metric passes. Breadth follows chain proof.

## 4. Pricing & packaging vision (test later, do not over-claim now)

Price signals Dec 2026: ChatPRD ~$15–29, Linear $10–16/user, Notion AI $20/member, Productboard maker+credits, Aha $59. Pain P8: per-seat+credits punish small teams.

Vision packaging (Hypothesis to test in interviews):

- **Starter (free):** 1 project, tiny team seats generous, paste+spec+tasks+deck views, copy export. Acquisition wedge.
- **Team (flat workspace price target):** unlimited projects, tracker push, PPTX/share, history, Ask. Flat > per-seat for 4–8 teams.
- **Pro/Studio:** portfolio, two-way sync, agents, branding, priority support.
- **Enterprise:** SSO/audit/retention quote.
  Hackathon text may say only: demo free, no login. No pricing promise without test.

## 5. Moat sketch (why defensible if chain wins)

1. Evidence graph accumulation: claims/decisions/sources compound; switching loses why-history.
2. No-PM playbooks/templates tuned by real small-team outcomes (learn loop Phase 3).
3. Audience-view graph: every export snapshot links back; drift alerts need master known.
4. Trust audit trail: confirmations/decisions. Teams fear losing it.
5. Distribution wedge: free tiny-team tier + paste-first (no migration) vs setup-heavy rivals.

None exists on day one. Claim moat only as roadmap logic in Devpost; demo claims chain+tags+timed tests only.

## 6. Risks of “big” and mitigations

| Risk                                 | Mitigation                                                              |
| ------------------------------------ | ----------------------------------------------------------------------- |
| Build sprawl kills demo (Execution)  | Phase 0 fence strict; modules P1+ frozen during slice hardening         |
| Clone perception vs Notion/HiFred    | Hero = linked edit + tags. IDE/workspace chrome minimal in demo         |
| AI integration delays                | Rules/templates Phase 0; LLM Phase 1 inline only                        |
| Tracker sync rabbit hole             | Phase 1 one-way push preview; two-way Phase 2                           |
| Scope creep from user/team requests  | New features enter roadmap by pain trace (file 02 §6); else parked list |
| No retention after hackathon novelty | Phase 1 exit = real weekly use by 5 teams; else loop back to Empathize  |

## 7. Validation gates after Ideate (Prototype entry)

1. HiFred hands-check (15 min) — rival sentence truth.
2. Timed rebuild + trust probe on paper/WoZ or Phase 0 skeleton.
3. Hero 5-sec test muted.
   Replace/confirm Concept A only with evidence. Then Prototype: screen specs, sample data pack, exact Phase 0 build checklist, demo script skeleton.

## 8. Ideate exit

- [x] 3 concepts scored, winner A (+coach, +IDE later).
- [x] Full 12-module blueprint synthesized from rivals + gaps G1–G7.
- [x] Architecture, phases 0–4, pricing vision, moat, risks.
- [ ] User confirms “move to Prototype” or edits winner/scope.

Big is allowed. Order is locked: chain slice first, breadth phased. That is how big wins instead of collapsing.

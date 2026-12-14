# OneSource PM v2 — Architecture

Separate platform into layers. Brain owns truth. Views render and reference. (Model detail: `02-product-brain.md`.)

Plain words:

- Layer = job group in system.
- Candidate = suggested tool, not locked choice. Check licence, fit, cost before adopt. (Hypothesis until evaluated.)

---

## 1. Ten layers

| Layer               | Responsibility                                             |
| ------------------- | ---------------------------------------------------------- |
| Experience          | Workspace areas, editors, canvas, roadmaps, dashboards     |
| AI Interaction      | Chat, inline editing, agent workflows                      |
| Agent Orchestration | Planning steps, tool calls, permissions, execution control |
| Product Brain       | Structured entities, relationships, versions (file 02)     |
| Knowledge           | Documents store, semantic search, source retrieval         |
| Change Intelligence | Dependencies, impact analysis, conflict detection          |
| Artifact Engine     | Documents, diagrams, decks, reports rendered from Brain    |
| Workflow Engine     | Tasks, approvals, events, notifications                    |
| Integration         | Jira, Linear, Figma, GitHub, analytics, docs/chat tools    |
| Data and Security   | Persistence, identity, access control, audit               |

Rule chain: AI Interaction proposes through Orchestration. Orchestration checks permissions. Brain changes only on approval event. Artifact Engine renders; never masters facts.

## 2. Suggested technology direction (candidates)

For initial production-oriented build:

- Frontend: Next.js, React, TypeScript.
- Rich-text editor: Tiptap.
- Canvas: React Flow for structured diagrams; tldraw candidate for freeform canvas.
- Database: PostgreSQL.
- Semantic retrieval: pgvector.
- AI orchestration: typed tool-calling with durable workflow execution.
- Background jobs: Temporal, or simpler queue first.
- Realtime collaboration: Yjs-based sync.
- Object storage: S3-compatible.
- API: TypeScript services or FastAPI.

Status per item: Candidate. Evaluate current licence, compatibility, operational cost before lock. No item is Verified decision.

Demo slice exception (from v1, still valid): Phase 0 can run browser-local with template generation, no live AI key. Production layers above arrive Phase 1+. Do not let candidate stack delay validation (file 06 Phase 0).

## 3. Design rules that protect coherence

1. Brain owns canonical product state.
2. Documents/roadmaps/diagrams/decks reference state by entity id.
3. Structured entities = authoritative facts. Rich docs = human explanation. Links join them.
4. Fact change → review flag + proposal. Explicit approval for consequential updates.
5. External execution systems may own task state. Brain stores external id, url, sync state, last-sync diff. Silent overwrite forbidden.
6. Every AI write path logs: actor (human/agent+model), sources used, proposal diff, approval, version bump.
7. Exports are snapshots: immutable, timestamped, Brain-linked. Snapshot never feeds back as truth.

## 4. Data flow examples

**Read (Ask):** User pins entities → Knowledge retrieval over sources/Brain → Copilot answers with citations or refuses → no writes.

**Write (Edit):** Select text/object → Copilot proposes diff → Change Preview → human approves → Orchestration applies via Brain versioned update → Artifact Engine re-renders views → stale flags clear.

**Agent:** Plan Mode steps shown → user approves scope → durable workflow executes typed tools step by step → failures recorded in activity history → final proposals await per-item approval where consequential.

**External sync:** Push task → preview mapping → send → store externalId/url → poll/webhook diff → client edits shown as drift proposal, never auto-merged silently.

## 5. Open evaluations before lock

- Canvas engine: structured (React Flow) vs freeform (tldraw) vs hybrid. Test linked-element updates + export needs.
- Editor: Tiptap collaboration cost with Yjs; comment/version model fit.
- Vector search scale: pgvector sufficient until when? Measured by source count, not guess.
- Workflow durability: Temporal operational weight vs simple queue for MVP agent runs.
- Model layer: provider choice, cost visibility per workspace (Module 1), eval sets for cited answers.
- Tenancy/security: workspace isolation, role checks in Orchestration layer, audit retention.

Prototype stage picks smallest stack that passes MVP workflow (file 06). Re-evaluate at each phase gate.

---

Next: `06-mvp-and-roadmap.md`.

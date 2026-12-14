# Development Plan — LOCKED

Status: **Locked by user. Last plan part before coding. Do not start coding until user says so.**
Method: **Hybrid — Foundation First + Vertical Feature Development + Continuous Integration.**
This plan controls how we build. Vision v1.0 (`docs/06-vision-v1/`) controls what we build.

## 1. Method verdict

| Approach                           | Verdict               | Reason                                                           |
| ---------------------------------- | --------------------- | ---------------------------------------------------------------- |
| Feature by feature only            | Good                  | Each feature usable; architecture can drift                      |
| Layer by layer only                | Not recommended alone | Backend may finish with no working product                       |
| Build everything, integrate at end | Avoid                 | Integration problems pile up                                     |
| **Hybrid**                         | **Best — LOCKED**     | Shared base first, then complete features, integrated one by one |

Rule: **Foundation → Minimum Core Platform → Complete Feature → Immediate Integration → Validation → Next Feature.**
Do not wait until the end to integrate. Do not overbuild all 353 capabilities upfront. Make interfaces that can grow.

## 2. Stage 1 — Project Foundation

Set up the full project skeleton first:

- Monorepo (one repo, several packages)
- Next.js frontend
- Backend API
- PostgreSQL database (one database for the product)
- Authentication foundation (sign-in base)
- AI provider abstraction (one door to all AI models; swap providers without rewriting features)
- Shared types and schemas (one definition used by frontend and backend)
- Testing framework
- Docker development environment (one command starts everything)
- CI/CD foundation (auto checks on every change)

**Stage 1 deliverable:** `docker compose up --build` starts the web app, backend API, PostgreSQL, worker, basic workspace UI, and health checks — locally, in one go.

## 3. Stage 2 — Core Platform Layers (minimum shared base)

Build only the base every feature needs:

- Workspace management
- Project management
- Product Brain foundation (the memory store other features read/write)
- Artifact storage (files/documents made in OneSource)
- AI model gateway (one controlled door to AI models)
- Agent tool framework (how agents call tools safely)
- Event and change tracking
- Permissions and sandbox boundaries (who may change what; AI writes need approval)

**Stage 2 deliverable:** A working platform ready to support features. No feature UI yet.

## 4. Stage 3 — Feature-by-feature vertical slices (LOCKED order)

Build features in this order. Each feature is a **complete vertical slice**, not a loose part:

| #   | Feature                             |
| --- | ----------------------------------- |
| 1   | Cursor-like IDE workspace           |
| 2   | AI Chat: Ask, Plan, Agent           |
| 3   | Product Brain and context retrieval |
| 4   | Document Studio                     |
| 5   | Research Agent                      |
| 6   | AI Canvas and diagrams              |
| 7   | Ideation Studio                     |
| 8   | Requirements Management             |
| 9   | Roadmap Studio                      |
| 10  | Task Management                     |
| 11  | Decision Intelligence               |
| 12  | Product Impact Graph                |
| 13  | Presentations                       |
| 14  | Product Analytics                   |
| 15  | Collaboration                       |
| 16  | External integrations               |

Each feature includes all of these before it counts as done:

- Database changes
- Backend logic
- API endpoints
- Frontend UI
- AI tools, where needed
- Product Brain connection
- Automated tests
- End-to-end check (full flow run through)

**A feature is complete only when it works inside OneSource** — not when a screen or endpoint exists alone.

## 5. Development cycle (same for every feature)

**Define → Design → Implement → Integrate → Test → Validate → Complete**

Example — AI Canvas, done right:

1. Build the canvas UI.
2. Make diagrams editable.
3. Connect AI diagram generation.
4. Save diagrams as workspace artifacts.
5. Link diagram parts to Product Brain items.
6. Add undo/redo and version history.
7. Test the full workflow.
8. Only then move to the next feature.

## 6. Architecture decision — modular monolith

**Decision: one deployable app with clear modules inside. Not microservices** (many separate services) at the start. Modules can split later if needed.

```text
onesource/
├── apps/
│   └── web/                 # Next.js frontend
├── services/
│   ├── api/                 # Backend API
│   └── worker/              # Background jobs (agents, research)
├── packages/
│   ├── database/            # PostgreSQL schema and queries
│   ├── shared/              # Shared types and schemas
│   ├── ai-core/             # AI model gateway (provider abstraction)
│   ├── agent-runtime/       # Agent tool framework
│   ├── product-brain/       # Product Brain models and retrieval
│   ├── artifact-engine/     # Artifacts and proposals
│   └── ui/                  # Shared UI components
├── infrastructure/          # Docker, deploy config
├── tests/
└── docs/
```

These folders are **logical boundaries inside one system**, not separate services to deploy. One command builds and runs all of it.

## 7. Completion gate (every feature must pass all)

| Check                              | Required |
| ---------------------------------- | -------- |
| Frontend implemented               | Yes      |
| Backend implemented                | Yes      |
| Database integrated                | Yes      |
| AI working, if the feature uses AI | Yes      |
| Product Brain connected            | Yes      |
| Tests passing                      | Yes      |
| Existing features still work       | Yes      |
| Documentation updated              | Yes      |

## 8. Tracking files we will maintain

| File                    | Holds                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------- |
| Master Development Plan | All stages, subphases, dependencies (this file leads; detail files added as we go) |
| Feature Registry        | 16 features above: Planned → In progress → Integrated → Tested → Completed         |
| Architecture Decisions  | Why each choice was made (small decision log)                                      |
| Integration Contracts   | How modules talk to each other (inputs, outputs, rules)                            |
| Progress Tracker        | What truly works vs. what is only written                                          |

Update these as work happens. Never mark done what is not tested end to end.

## 9. First coding milestone (Stage 1, agreed)

`docker compose up --build` must launch:

- OneSource web application
- Backend API
- PostgreSQL
- Background worker
- Basic workspace UI
- Health checks (simple "is it alive" signals per service)

Then we work in order: **Stage 1 → Subphase 1.1 → 1.2 → 1.3 …**, each part implemented, integrated, tested, and marked complete before the next.

## 10. Relation to Vision v1.0 stages (no conflict)

- Vision v1.0 **Stages 0–12** (`06-vision-v1/06-platform-build-order.md`) say _what_ to validate and build, in product order.
- This plan's **Stages 1–3** say _how_ to engineer it: foundation, shared base, then the 16 vertical slices.
- Map on use: Vision Stage 0 research still comes first when user says go. Vision Stages 3 (Prototype) practices — fastest proof screens — inform each slice's Design step. Vision Stage 11 validation = this plan's Test/Validate steps, then a final hardening pass.
- The 16-feature order above is the locked engineering order. Vision P0 items (Brain, Diff, Sandbox…) land inside slices 2, 3, 11, 12.

## 11. Open choices to lock at Stage 1 (not now)

- Next.js version and app structure, API style, auth method, AI providers behind the gateway, test runner. Decide in Subphase 1.1 with reasons recorded in the decision log. This plan names no versions on purpose.

## Gate

Do not write code until the user says start. Next user action: say **start Stage 1**, or name edits to this plan.

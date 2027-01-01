# Framelyt PM

**The AI-native product development IDE.**

Framelyt is one workspace where a product manager and an AI agent research, define, plan, and execute a product together. It is not a dashboard and not a chatbot sitting on top of your docs. It is an IDE for product work: a persistent Product Brain, connected documents, artifacts and decisions, and an agent that works through plans with your approval at every step.

Built with a real backend, a real editor workspace, and a permission-checked agent runtime.

![Framelyt launch film: the lost thread, Ask mode with evidence, an approved plan, and staged changes in the IDE](assets/brag.gif)

---

## The problem

Most product teams lose the thread long before they lose time.

- **The evidence lives in different places.** Research notes sit in a doc, feedback in a chat, a decision in a meeting, the metric in a spreadsheet. By the time someone asks "why did we choose this?", the reason is gone.
- **AI writes better than anyone can read.** A model can produce a plan, a spec, or a slide in seconds. But it writes each artifact as a loose file, disconnected from the facts behind it. Nobody can check where the answer came from.
- **Editing has no consequence.** Change one requirement and you find out what broke only after someone looks. Today a PM must re-read every document, trace the roadmap, and hope nothing important slipped.
- **Agents are either too dangerous or too weak.** Full access agents can change anything with no review. Read-only agents can only talk. Real product work needs the middle: authorized work, staged changes, and a human decision.
- **Existing tools are dashboards.** A dashboard shows status. It does not let you think, write, plan, and ship in one place with your data attached.

Framelyt exists to close that gap.

---

## The solution

Framelyt gives product teams **one connected workspace** with three ideas at its center:

1. **A Product Brain** — a structured, versioned model of your product. Every fact, requirement, decision, task, and metric is an object with links and history. Nothing is a loose copy.
2. **An IDE, not a dashboard** — an explorer, editor, tabs, a command palette, and a global search that all live around the same project data.
3. **An agent that proposes, and a person that decides** — the AI works through a plan, tools are permission-checked, writes are staged as drafts, and nothing is applied without a human approval.

The signature moment is simple: you remove something from scope, or change one requirement. Framelyt shows you what else changes — which documents need a look, which decisions support it, which tasks or milestones depend on it — and how each change is approved. You see the impact before you act.

![The Product Development Loop](assets/framelyt-product-loop.png)

---

## What it is

| You want                             | Framelyt gives you                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| A single place for product knowledge | A Product Brain with sources, entities, versions, and relationships                 |
| AI help on real product work         | Ask, Plan, and Agent modes, backed by permission-checked tools                      |
| Answers you can trust                | A read-only Ask mode that returns sources and says when evidence is thin            |
| Safe automation                      | A plan you edit and approve, an agent that runs it, and staged drafts               |
| Visibility into change               | Change history, field and text diffs, and impact analysis across the graph          |
| A workspace you can live in          | Project explorer, tabs, editor, command palette, global search, and a status center |

Framelyt is **not** a code editor replacement. Production code stays in your code tools. Framelyt owns the product lifecycle and the link between product intent and implementation.

---

## Features

### 1. A Product Brain that actually remembers

- Entities with strict shapes per type: sources, insights, opportunities, goals, products, requirements, features, tasks, decisions, milestones, metrics.
- **Sources** attached to entities with an excerpt and a verification status, so every claim can point back to where it came from.
- **Relationships** between entities (`DEPENDS_ON`, `BLOCKS`, `IMPLEMENTS`, `SUPERSEDES`, `DERIVED_FROM`, `SUPPORTED_BY`), used by impact analysis and the explorer.
- **Versions** with optimistic concurrency. A stale version update is rejected instead of overwriting someone else's work.
- **Archived and restored** projects, with writes blocked on archived projects.

### 2. An IDE built for product work

- **Project explorer** with grouped navigation across research, ideation, requirements, tasks, decisions, artifacts, and more, with counts from real data and per-project recent files.
- **Tabbed editor** with a tab bar, dirty state, save workflows, and separate editors per artifact.
- **AI assistant panel** with chat history, model selection, source chips, plan cards, and run results.
- **Command palette** (`Ctrl/Cmd+K`) to jump around and run actions.
- **Global search** across a project's artifacts and knowledge.
- **Activity and status center** for runs, approvals, and change records.
- **Responsive IDE shell** with a collapsible sidebar, resizable panels, and a dark theme that persists.

### 3. AI that answers with evidence

- **Ask mode** is read-only by design. It gathers context from the active artifact, selected entities, and knowledge search, then answers with source chips and an uncertainty level. It states plainly when the evidence is thin.
- **Plan mode** asks the model for a structured plan: summary, assumptions, risks, steps, dependencies, required tools, expected output, completion criteria, and effort with uncertainty. The server validates every step before storing it.
- **Agent mode** runs an approved plan through the existing runtime. Tools are explicit, permission-checked, and capped (up to 10 steps, 10 seconds per step, no automatic retries).
- **Model providers** are pluggable (OpenAI, Anthropic, Google) behind one gateway, with timeouts, retries, token budgeting, and usage logging that never includes prompt text or secrets.

### 4. Plans that are safe to run

- A plan is a **proposal** until you approve it. Editing it resets it to proposed.
- The server rejects duplicate step ids, unknown tools, self- or cyclic dependencies, and more than 10 steps — with a 400 and nothing stored.
- Execution maps each step to its tool, and **writes stay staged**. A draft is never applied by the agent.
- **Approvals are a human gate.** The agent has no approve or publish permission. Approve and apply happen in the UI, in the Overview.
- Failed or cancelled runs are honest and terminal. A retry creates a new run; nothing is silently resumed.

### 5. Change intelligence

- **Change history** with field diffs and text diffs, plus who did it, when, and why.
- **Impact analysis** that walks the relationship graph in both directions and reports what an entity touches. It is explicitly inferred, and it never claims certainty.
- **Artifact revisions** that are never edited. Restoring a version copies it forward, so old history stays readable.

### 6. Permissions that hold

- **Deny by default.** A non-member gets a 404, not a 403, so the existence of a workspace or project stays hidden.
- **Roles:** owner, admin, member, viewer. Minimum roles are checked per action.
- **Tool permission map.** The agent holds no approve, publish, or external access. Ask and Plan run read-only tools.
- **One error shape** across the API: validation 400, anonymous 401, wrong role 403, outsider 404, stale version 409, body too large 413.
- **Audit events** written on domain writes, readable per workspace, with metadata kept free of secrets.
- **Outbox pattern** for background work, with consumed-event keys so a retried job does not run twice.

---

## How it fits together

Framelyt is a full stack, not a demo page. The web app talks to a NestJS API, which talks to a database and an AI gateway. A worker handles background jobs.

```
Browser (Next.js + React)
        │  JSON / Zod-validated contracts
        ▼
API (NestJS)  ──►  Authorization + Zod validation + audit + outbox
        │                    │
        ▼                    ▼
  Product Brain,      AI gateway (pluggable provider)
  artifacts,          (OpenAI / Anthropic / Google / test adapter)
  knowledge,
  agent runtime
        │
        ▼
  Prisma + SQLite (Postgres ready for production)
```

![Framelyt system architecture](assets/framelyt-architecture.png)

The architecture diagram is intentionally plain: an experience layer, an application platform, domain services, and shared foundations. It shows where the product ideas live, not only where the files live.

---

## The product loop

Framelyt is built around one loop, not a list of features:

**Evidence → Shared truth → Clear definition → Trusted execution → Learn**

Every round makes the next one better. A decision stays connected to the evidence behind it, and a change stays connected to what it affects. That is why the product feels less like a generator and more like a workspace.

![The Product Brain](assets/framelyt-product-brain.png)

---

## Try it locally

Requirements: Node 24, pnpm 11.9.0, and the dependencies listed below.

```bash
pnpm install
pnpm dev
```

- Web: http://localhost:3000
- API: http://localhost:4000/api/v1/health/live
- API docs (OpenAPI UI): http://localhost:4000/api/docs
- Static local-dev login (seeded by `pnpm dev`): `demo@framelyt.local` / `DemoPass123!` — local development only; override with the `SEED_DEMO_PASSWORD` env var. Or create your own account at http://localhost:3000/login.

Other useful commands:

```bash
pnpm build          # build every app and package
pnpm typecheck      # TypeScript checks
pnpm lint           # ESLint
pnpm test           # unit and API tests
pnpm test:e2e       # browser end-to-end tests
pnpm security:check # secret scan
```

`pnpm dev` is the one-command bootstrap: it creates `.env` from `.env.example` on first run (with a generated `BETTER_AUTH_SECRET`), generates the Prisma client, applies migrations to the local SQLite database, and seeds the demo workspace — then starts web and API together. Edit `.env` afterwards to set real keys. Leave the AI provider keys empty to run with the built-in test provider. That provider is deterministic and is for development only.

Docker is available for the local stack:

```bash
pnpm docker:up
pnpm docker:down
```

---

## Project shape

Four apps and eight shared packages:

| App                        | Job                                                                         |
| -------------------------- | --------------------------------------------------------------------------- |
| `apps/web`                 | The IDE: Next.js, React, Tailwind, the assistant and explorer               |
| `apps/api`                 | NestJS API: auth, authorization, domain services, AI gateway, agent runtime |
| `apps/worker`              | Background jobs on Redis / BullMQ                                           |
| `packages/shared`          | Zod schemas and DTOs used by both sides                                     |
| `packages/ai-core`         | Provider registry and model abstraction                                     |
| `packages/database`        | Prisma schema, migrations, and seed                                         |
| `packages/product-brain`   | Brain domain primitives                                                     |
| `packages/agent-runtime`   | The permission-checked agent runtime                                        |
| `packages/artifact-engine` | Artifact versions and drafts                                                |
| `packages/event-system`    | Outbox and event dispatch                                                   |

The code is a TypeScript monorepo with strict typing, Prettier, Husky, and Turbo for task orchestration.

---

## Local Ollama (default AI provider)

Local/dev runs default to a local Ollama model (`mimo-v2.6:9b`) via the OpenAI-compatible adapter: pull the model (`ollama pull mimo-v2.6:9b`), then copy `.env.example` — it already sets `AI_PROVIDER=openai-compatible`, `OPENAI_BASE_URL=http://localhost:11434/v1`, `OPENAI_API_KEY=ollama`, and `AI_TIMEOUT_MS=180000`. With no env at all, the API also auto-selects the adapter when the base URL is a loopback `:11434` URL with a key present. For the deterministic fake provider (tests/CI), set `AI_PROVIDER=test`. Real-model E2E specs live in `tests/e2e/ollama/` and run serially with `OLLAMA_E2E=1`; evidence and deferrals are recorded in `plans/stage-3-feature-development/90-ollama-mimo-e2e-validation.md`.

## Status

Framelyt is an active build. The core is working and tested, and later stages are planned in detail.

What is proven by the current checks (from the latest handoff and test records):

- The main IDE flow works end to end in browser tests: sign up, create a workspace and project, open the IDE, work with tabs, ask a question, run a plan, review an approval, and confirm that another user cannot see the project.
- API integration tests cover the domain rules: roles, stale versions, staged approvals, plan validation, and cross-workspace isolation.
- Unit tests cover shared contracts, config, observability, AI core, and the worker.
- A security scan checks for committed secrets.

What is not live yet, and should not be read as done:

- **No real AI provider is connected.** Replies come from the test provider. Real provider calls and model tool-calling are not proven here.
- **Docker is not run on this machine.** The Dockerfile and compose file exist; they have not been exercised.
- **CI exists but has never run on GitHub.** The workflow file is there; a green pipeline is not claimed.
- **Redis / BullMQ** is coded, but local runs use an in-process fallback. Live Redis recovery is not proven.
- **Search is keyword only.** Semantic and hybrid search are not available.
- **Session and UI state stay in the browser.** There is no cross-device sync, and unsaved editor text is not persisted.
- **The agent panel cannot create a staged change on its own.** Proposed changes are created through the agent API; the assistant surfaces the run and the review link.

These are known limits, not hidden ones. The build plan and progress tracker record the same state.

---

## Roadmap

Framelyt is planned in stages. The near-term work continues the AI chat series (Ask, Plan, Agent) and then the broader platform.

- Finish Agent Mode so an approved plan runs as an authorized run and shows the staged change and review link.
- Add model tool-calling so the model can choose tools within the same permission boundary.
- Add live Redis and worker paths, and prove restarts and recovery.
- Add semantic and hybrid search.
- Add cross-device settings and a per-user settings API.
- Add a real admin surface for audit events.
- Continue the product lifecycle modules: canvas, roadmaps, presentations, and impact intelligence.
- Run the full Docker, CI, and real-provider paths and report what passes.

---

## Design

Framelyt uses a restrained, technical visual system: deep navy, electric cyan, violet, and mint. It is built to feel like a tool, not a marketing page.

- **Navy** `#071329` — canvas and surfaces
- **Cyan** `#35E6FF` — primary actions and focus
- **Violet** `#A86CFF` — planning and AI
- **Mint** `#62F2C0` — success and verified evidence
- **Amber** `#F5C85A` — to confirm or needs attention

Text contrast is handled for small text. The UI is built with accessibility in mind: keyboard navigation, labelled controls, reduced-motion support, and screen-reader labels. It is WCAG 2.2 AA-oriented, not a certified audit.

Brand assets are editable SVG sources with PNG exports:

| Asset                           | Use                                |
| ------------------------------- | ---------------------------------- |
| `assets/framelyt-logo`          | Project thumbnail, favicon, avatar |
| `assets/framelyt-wordmark`      | Header and presentation title      |
| `assets/framelyt-product-loop`  | Product story and demo explanation |
| `assets/framelyt-architecture`  | Technical architecture             |
| `assets/framelyt-product-brain` | Product Brain illustration         |
| `assets/framelyt-ide-showcase`  | Main showcase image                |
| `assets/brag.mp4` / `brag.gif`  | Launch film and its README GIF     |

To regenerate the PNGs from the SVG sources:

```bash
pnpm exec node scripts/render-assets.mjs
```

---

## Contributing

1. Read the build plan before you start. Scope is explicit; do not add features outside the current phase.
2. Keep shared schemas in `packages/shared`. The API validates every request body with them.
3. Add tests for behavior, not just for code. A change is done when the flow is proven, not when it compiles.
4. Run the checks before you push:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm security:check
```

5. Do not commit secrets. The secret scan will stop a build.

Package names still use `@onesource/*`. The visible product name is Framelyt. Renaming the packages touches every import, so it is deliberately deferred.

---

## License

Not set yet. Decide before you publish.

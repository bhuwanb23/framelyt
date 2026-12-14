# Stage 2 Overview — Core Platform Layers

Project name in user text: OneSource PM. Product name in code: Framelyt.
Previous stage: Stage 1, Project Foundation. Status: Completed (user-reported, Dec 14, 2026).
Current stage: Stage 2, Core Platform Layers. Status: Ready for implementation.
Next stage: Stage 3, Feature-by-Feature Development.

## User text (as sent, Dec 14, 2026)

Stage 2 turns the skeleton into an intelligent, connected platform. It builds shared engines. It does not build Document Studio, AI Canvas, Roadmap Studio, or Research Studio yet.

Principle: Implement → Integrate → Test → Validate → Complete → Next subphase.

### Objectives

By the end of Stage 2, the product should have:

- A functional workspace and project management system.
- A persistent Product Brain with structured product knowledge.
- A versioned artifact storage system.
- A knowledge ingestion and retrieval engine.
- An AI context assembly engine.
- A functional agent runtime.
- Secure tool execution and agent sandboxing.
- A reliable product event system.
- A relationship and dependency engine.
- A change tracking and diff engine.
- A workflow and approval engine.
- End-to-end integration across all these components.

Final outcome: an AI agent can access an authorized workspace, understand existing information, retrieve relevant documents and evidence, create a proposed artifact, modify a draft, identify related entities, detect affected artifacts, submit consequential changes for approval, apply approved changes, and preserve history and evidence.

### Architecture

Enhance the modular monolith. Do not create new services without need.

| Layer               | Responsibility                                      |
| ------------------- | --------------------------------------------------- |
| Workspace Domain    | Users, workspaces, projects, access                 |
| Product Brain       | Canonical product entities and knowledge            |
| Artifact Engine     | Documents, diagrams, other artifact representations |
| Knowledge Engine    | Ingestion, indexing, retrieval                      |
| AI Context Engine   | Context selection and prompt assembly               |
| Agent Runtime       | Planning, tools, execution, checkpoints             |
| Agent Sandbox       | Isolation, permissions, safe changes                |
| Event System        | Reliable product-domain events                      |
| Relationship Engine | Links and dependencies                              |
| Change Engine       | Versions, diffs, impact analysis                    |
| Workflow Engine     | Reviews, approvals, state transitions               |
| Observability       | Tracing, logs, usage, failures                      |

Stack note in user text: Next.js, NestJS, PostgreSQL, Prisma, Redis, BullMQ, TypeScript, Zod, AI provider abstraction, Docker Compose.

Repo note: Stage 1 uses SQLite by user decision (Phase 1.5), not PostgreSQL. No dedicated graph or vector database until a PostgreSQL-based approach shows a concrete limit. Keep SQLite unless user says to change.

### Roadmap — 12 subphases, 68 units

| Subphase | Name                                 | Units |
| -------- | ------------------------------------ | ----- |
| 2.1      | Workspace and Project Domain         | 5     |
| 2.2      | Product Brain Data Model             | 7     |
| 2.3      | Artifact Storage and Versioning      | 6     |
| 2.4      | Knowledge Ingestion and Retrieval    | 6     |
| 2.5      | AI Context Engine                    | 5     |
| 2.6      | Agent Runtime and Tool Execution     | 7     |
| 2.7      | Agent Sandbox and Permissions        | 6     |
| 2.8      | Product Event System                 | 5     |
| 2.9      | Relationship and Dependency Engine   | 5     |
| 2.10     | Change Tracking and Diff Engine      | 5     |
| 2.11     | Workflow and Approval Engine         | 6     |
| 2.12     | Integration, Validation, and Handoff | 5     |

Implement sequentially. Each subphase must integrate with all prior work.

## Build decisions pending

- Wait for user detail text per subphase, as in Stage 1.
- Do not code Stage 2 until user says to start.
- Keep SQLite unless user changes Phase 1.5 decision.

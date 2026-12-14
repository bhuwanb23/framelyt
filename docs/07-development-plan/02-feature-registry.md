# Feature Registry — 16 Vertical Slices

Status words only: **Planned → In progress → Integrated → Tested → Completed.**
Never mark Completed until the completion gate in `01-development-plan.md` §7 passes.
All rows start **Planned**. No coding starts until the user says start Stage 1.

| #   | Feature (Stage 3 order)             | Vision v1.0 link                       | Status  |
| --- | ----------------------------------- | -------------------------------------- | ------- |
| 1   | Cursor-like IDE workspace           | IDE shell 1–20                         | Planned |
| 2   | AI Chat: Ask, Plan, Agent           | Chat modes; Brain read/write           | Planned |
| 3   | Product Brain and context retrieval | Brain 49–67                            | Planned |
| 4   | Document Studio                     | Living Documents 141–168               | Planned |
| 5   | Research Agent                      | Research 68–92                         | Planned |
| 6   | AI Canvas and diagrams              | Living Canvas 113–140                  | Planned |
| 7   | Ideation Studio                     | Ideation 93–112 (+Challenge Mode)      | Planned |
| 8   | Requirements Management             | Requirements 188–205                   | Planned |
| 9   | Roadmap Studio                      | Roadmap 206–225 (+Simulation)          | Planned |
| 10  | Task Management                     | Execution 226–244                      | Planned |
| 11  | Decision Intelligence               | Decisions 245–262                      | Planned |
| 12  | Product Impact Graph                | Artifact Lineage 349–353; Product Diff | Planned |
| 13  | Presentations                       | Presentations 263–280                  | Planned |
| 14  | Product Analytics                   | Analytics 281–295                      | Planned |
| 15  | Collaboration                       | Collaboration 296–310                  | Planned |
| 16  | External integrations               | Integrations 311–329                   | Planned |

Base work before slice 1 (no feature number):

| Base                         | Covers plan                                                                                           | Status  |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- | ------- |
| Stage 1 Project Foundation   | Monorepo, Next.js, API, PostgreSQL, auth base, AI gateway stub, shared types, tests, Docker, CI       | Planned |
| Stage 2 Core Platform Layers | Workspace, Project, Brain foundation, artifacts, AI gateway, agent tools, events, permissions/sandbox | Planned |

Rule per feature: database + backend + API + UI + AI tools (if needed) + Brain link + tests + full-flow check, then update this table and the Progress Tracker.

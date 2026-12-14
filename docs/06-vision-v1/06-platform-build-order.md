# Vision v1.0 — IDE Shell, Platform, Build Order

Sections: §1 AI-Native Product IDE (1–20) · §15 Collaboration (296–310) · §16 Integrations (311–329) · §17 Platform/Security (330–348) · §18 Five Additions (349–353) · §19 Build First · §20 Stages 0–12.

Plain words:

- Vertical slice = one full user journey through many modules, thin in each.
- Gate = pass bar to next stage. Fail = fix or stop.
- Branch/diff/lineage = software ideas (parallel versions, compare, trace origin) applied to product work.

---

## 1. AI-Native Product IDE (§1, 1–20)

Main interface: humans + agents in one environment. Three-panel Cursor-like layout: explorer | editor/canvas | AI panel (layout customisable, 14).

Workspace:

- 1 Multi-project workspaces · 4 Project file explorer (artifact tree over Brain objects)
- 15 AI-generated project structures · 16 Project templates
- 14 Layout customization · 10 Multiple tabs · 11 Split-screen

AI interaction:

- 3 Integrated AI chat · 5 Ask Mode · 6 Plan Mode · 7 Agent Mode · 8 Manual editing
- 9 Inline AI editing · 12 Context-aware autocomplete · 13 Command palette

Navigation and safety:

- 2 Three-panel interface · 20 Global search (objects + semantic, Brain 51)
- 17 Undo/redo · 18 Change previews/diffs · 19 Workspace snapshots (named restore points)

Signature experience: ask AI to work on product → watch artifacts created/edited in Sandbox → review diffs → approve. P0 slice: explorer + chat modes + editor + diff preview. Full customisation later.

## 2. Collaboration and Team Workspace (§15, 296–310)

- 296 Team workspaces · 297 Shared projects · 298 Real-time collaboration
- 299 Comments · 300 Mentions · 301 Review requests · 302 Approval workflows
- 303 Activity feeds · 304 Notifications · 305 Role-based permissions · 306 Guest access
- 307 Shareable views · 308 Team templates · 309 Workspace history · 310 Team dashboards

Priority P1. MVP needs shareable view + basic roles only.

## 3. Integrations and Extensibility (§16, 311–329)

- Knowledge/docs: 311 Google Drive · 312 Notion · 313 SharePoint
- Communication/meetings: 314 Slack · 315 MS Teams
- Design/dev/delivery: 316 Figma · 317 GitHub · 318 GitLab · 319 Jira · 320 Linear
- Analytics: 321 PostHog · 322 Mixpanel · 323 Amplitude
- Open platform: 324 MCP connections (tool protocol) · 325 Custom APIs · 326 Webhooks
- 327 Import/export framework · 328 Custom automations · 329 Plugin architecture

Rule: paste/import works with zero integrations (G7 kept). Connectors deepen; never gate core loop. P1: Jira/Linear/Figma first.

## 4. Platform, Security, Administration (§17, 330–348)

Production essentials, phased:

- Access: 330 Authentication · 331 Workspace isolation · 332 Role-based access · 346 Enterprise SSO · 348 Admin controls
- Data safety: 333 Secure file storage · 334 Encryption · 336 Export/deletion · 345 Backup/recovery · 347 Retention policies
- Oversight: 335 Audit logging · 337 AI usage monitoring · 338 Model configuration · 339 Agent permission controls
- Agent/tool limits: 340 Sandbox isolation · 341 Tool access restrictions · 342 Rate limiting · 343 Cost monitoring · 344 Error monitoring

MVP minimum: auth, isolation, basic roles, audit log (who/what/when), export/delete. Enterprise items on demand only.

## 5. Five Additions (§18, 349–353) — signature candidates

1. **Product Branches:** parallel directions (`mvp-low-cost` / `mvp-premium`). Agents develop each in Sandbox. Compare assumptions/trade-offs (Product Diff). Merge approved decisions into main only.
2. **Product Diff:** compare two versions/branches across requirements, roadmap, decisions. Inline diff UI (extends 18, 159, 260).
3. **Product Review Agent:** continuous checks — missing evidence, contradictions (61), incomplete specs (201). Proposes fixes; human approves.
4. **Workspace Replay:** reconstruct idea evolution research→decisions→execution from events (56). Time Travel (261) as guided replay.
5. **Artifact Lineage:** trace any doc/diagram/task/slide to exact evidence + decisions + agent/model inputs. Powers trust + audit.

Team pick: Branches especially liked. All five = Hypothesis differentiators. Stage 0–3 tests value before deep build. P1: Branches (after P0 Diff/impact preview).

## 6. Build first (§19) — vertical slice, not 353 tasks

353 capabilities share engines: Brain (49–67), agent runtime (38–48), IDE shell (1–20), artifact/proposal engine. Build engines + one journey.

| Priority | Capability                                   | Why                       |
| -------- | -------------------------------------------- | ------------------------- |
| P0       | Workspace + artifact explorer (1, 4)         | Persistent environment    |
| P0       | AI chat Ask/Plan/Agent (3, 5–7)              | Cursor-like interaction   |
| P0       | Product Brain, source links (49–67)          | Reliable context          |
| P0       | Research import + synthesis (68–92 lite)     | Starts from real evidence |
| P0       | Rich editor + PRD generation (141–145)       | Useful work product       |
| P0       | AI canvas, editable diagrams (113–119 lite)  | Visual thinking           |
| P0       | Requirements + simple roadmap (188–207 lite) | Definition → planning     |
| P0       | Task generation (226)                        | Planning → execution      |
| P0       | Product Diff + impact preview (251, §18)     | Differentiation proof     |
| P0       | Agent Sandbox + approvals (44, §2)           | Safe AI execution         |
| P1       | Product Branches                             | Alternative directions    |
| P1       | Presentation generator (263–280)             | Stakeholder communication |
| P1       | Research agents, web access (69)             | Deeper discovery          |
| P1       | Collaboration (296–310)                      | Real teams                |
| P1       | Jira/Linear/Figma (316, 319, 320)            | Existing workflows        |

First milestone (locked): user starts raw idea → agent researches/develops → connected artifacts → changes requirement → safely updates affected work. Excellent there = foundation proven.

## 7. Development stages (§20, 0–12)

Each stage: subphases, deliverables, acceptance criteria, completion gate (detail in Stage 0–2 docs when run).

| Stage                        | Objective                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------- |
| 0 Product Research           | Validate users, competitors, workflows, willingness to pay                      |
| 1 Product Definition         | Finalize positioning, capabilities, personas, boundaries (= this pack, confirm) |
| 2 UX Architecture            | IDE layout, navigation, interaction patterns                                    |
| 3 Prototype                  | Build/test core journey (impact moment, H-tests v2 file 07)                     |
| 4 Technical Architecture     | Brain, agents, data, security design (candidates v2 file 05, re-evaluate)       |
| 5 Platform Foundation        | Workspaces, identity, persistence, artifacts                                    |
| 6 AI Engine                  | Models, context, tools, agents, sandbox                                         |
| 7 Creation Studios           | Documents, canvas, structured artifacts                                         |
| 8 Product Management Engines | Requirements, roadmaps, tasks, decisions                                        |
| 9 Product Intelligence       | Graph, diffs, impact analysis, approvals                                        |
| 10 Integrations              | Research/design/delivery connectors                                             |
| 11 Validation + Hardening    | Accuracy, reliability, performance, security, usability                         |
| 12 Launch                    | Beta, onboarding, monitoring, feedback iteration                                |

Sequence rule: no stage skip on hope. Stage 0 evidence decides architecture weight (Stage 4).

## 8. Immediate next step

Stage 0 deep research + competitive validation:

- Which of 353 already delivered by rivals (live checks, dated table)?
- Where meaningful gaps remain (Branches? Lineage? Impact? Sandbox review?)
- Which single workflow is strongest reason to exist — confirm §6 milestone?

Then Stage 1 confirm → Stage 2 UX → Stage 3 Prototype. Outputs go to new `docs/07-stage0-research/` folder when run. This file stays master inventory; stage docs link feature IDs, never renumber.

---

End of Vision v1.0 pack. Master entries: `01-vision-and-positioning.md`, core engines: `02-product-brain-and-agents.md`.

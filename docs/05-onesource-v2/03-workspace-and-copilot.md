# OneSource PM v2 — Workspace and AI Copilot

**Six areas. One brain. One assistant everywhere.**
Areas are views into Product Brain (`02-product-brain.md`). They are not six separate products.

Plain words:

- Copilot = AI assistant inside workspace with Brain context.
- Agent Mode = Copilot does multi-step work, shows plan, waits for approval.
- Proposal = draft change. Nothing applies until human approves.

---

## 1. Six workspace areas

| Area         | Purpose                                | Main Brain objects                                |
| ------------ | -------------------------------------- | ------------------------------------------------- |
| Home         | Product overview, current priorities   | Project, goals, open To-confirm count, milestones |
| AI Workspace | Conversational product development     | Copilot, proposals, agent runs                    |
| Canvas       | Visual thinking and product design     | Diagrams, flows, linked elements                  |
| Documents    | Structured product documentation       | Docs referencing entities                         |
| Planning     | Roadmaps, requirements, execution      | Requirements, roadmap, tasks                      |
| Intelligence | Research, decisions, changes, insights | Sources, decisions, impact graph, history         |

Persistent Copilot reachable from every area. Context selection: user pins specific docs, decisions, research, roadmap items into prompt. Copilot cites ids used.

## 2. Five interaction modes

| Mode    | User does                | OneSource does                                                 | Writes?                 |
| ------- | ------------------------ | -------------------------------------------------------------- | ----------------------- |
| Ask     | Ask about product        | Retrieve + explain with citations. Refuses if not in workspace | No                      |
| Explore | Investigate problem/idea | Research, compare, synthesize options                          | Draft only              |
| Create  | Generate artifact        | Draft document, diagram, plan, deck                            | Proposal draft          |
| Edit    | Modify existing work     | Propose scoped change to selection                             | Proposal, needs approve |
| Agent   | Delegate workflow        | Plan steps → execute approved steps → report                   | Only approved steps     |

Example questions (Ask): What should we build next? Why was Feature A deprioritized? Biggest MVP gaps? Requirements without customer evidence? What changed since last planning meeting?

Example Agent run: "Analyze research, find top 3 opportunities, create comparison doc, draft MVP proposal."
Steps: retrieve research → extract evidence → identify opportunities → evaluate trade-offs → create draft → request approval.
User inspects reasoning, edits artifacts, approves. Agent activity history shows sources used, changes made, failures.

## 3. Copilot feature list (Module 1 detail in file 04)

- Context-aware chat with cited answers.
- Agent, Ask, Plan, Edit modes above. Plan Mode shows action sequence before any change.
- Inline editing: select text → clarify, find missing requirements, rewrite for executives, add acceptance criteria, flag assumptions, compare alternatives.
- Command palette: keyboard-first common operations.
- Change preview: diff before apply. Accept / reject / edit per proposal.
- Activity history: what AI changed, sources, failures, cost/usage visibility.
- Advanced later: multi-agent research, reusable instructions/custom workflows, parallel analysis, background jobs, reusable commands, model choice.

Key principle: AI proposes. Humans keep control over consequential decisions.

## 4. Signature flows

### Flow A — Start from one line

Type idea → Brain creates Project shell (To confirm fields) → Copilot proposes discovery plan → user approves → research workspace seeded. No generic PRD dump.

### Flow B — Remove feature (Impact Graph moment)

User removes appointment reminders → Brain walks links → impact list with suggested actions → user approves each → events logged, decision supersedes old decision. Detail in file 04 Module 9.

### Flow C — Agent research to MVP draft

Agent reads sources, themes problems, proposes 3 solutions, comparison matrix, visual map, candidate MVP, draft PRD, candidate tasks + milestones. All as proposals. User edits and approves item by item.

### Flow D — Canvas to document

Select journey cards on Canvas → "Turn into requirements" → draft requirements linked to cards + sources → approve → tasks/roadmap candidates offered.

## 5. Living surfaces (why areas feel alive)

- **Living Canvas:** card shows entity status, evidence count, owner, dependencies. Stale card flags review when entity changes.
- **Living Documents:** referenced fact changes → inline review flag, suggested update, accept/reject/edit. No silent rewrite.
- **Living Roadmap:** item shows linked requirements, capacity assumptions, conflicts. Scenario compare uses stated assumptions.

## 6. Collaboration surface

Comments, mentions, review requests, approvals, activity feed, notifications, shareable read-only views, guest access. Roles basic in MVP, full permissions later (Module 12).

## 7. Anti-patterns to avoid in UX

- Chatbot bolted on dashboard with no Brain access. Every answer cites or refuses.
- Auto-apply edits to approved objects. Proposals only.
- Six disconnected apps with export/import copies. Views render from Brain.
- Canvas drawings detached from entities forever. Draft allowed, flag until linked. (Open question, file 02 §10.)

---

Next: `04-twelve-modules.md` — full feature blueprint.

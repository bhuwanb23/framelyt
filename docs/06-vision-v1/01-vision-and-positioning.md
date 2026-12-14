# OneSource PM — Vision v1.0 Master

**Status: LOCKED DIRECTION. Vision v1.0 replaces v2 pack (`../05-onesource-v2/`) as master.**
v2 stays as history. Do not plan from v2 where it differs from this pack.
353 proposed capabilities. Long-term scope, not first-release promise.

Tagline: **Think. Research. Design. Plan. Build. Evolve.**
Core concept: **Cursor for Product Managers.**
Locked line: OneSource PM is an AI-native product development IDE (integrated development environment = one work space for humans and AI agents on product work) where users and AI agents research, ideate, design, document, plan, coordinate, and evolve any product in one persistent, connected workspace.

Plain words:

- IDE = one integrated work environment. Not a dashboard. Not a chatbot on top.
- Artifact = output: document, diagram, roadmap, task list, slides.
- Brain = persistent system that remembers product facts, sources, decisions, links.

---

## 1. Who and what coverage

Primary users:

- Product managers, startup founders, product designers, business analysts, small product teams.
- Wedge from research stays first: founder/lead, team 3–10, no full-time PM. Others join same workspace.

Product coverage:

- Software, SaaS (software as a service), mobile apps, AI products, internal tools.
- Eventually physical products. Software first.

## 2. Three decisions locked now

1. **IDE, not dashboard.** Workspace, editors, canvas, AI agents feel like one integrated environment. Signature experience: ask AI to work on product, watch it create/edit artifacts, review results.
2. **Product Brain is foundation.** Every feature must feed or use persistent product context. No feature ships as loose generator.
3. **Signatures = Product Branches + Artifact Lineage + Change Intelligence.** Stronger differentiation hypotheses than PRD/slide generation alone. (Hypothesis: test in Stage 0, file 06.)

## 3. Product boundary

- OneSource integrates with development environments. It does NOT replace Cursor for writing production code.
- Its responsibility: product lifecycle + connection between product intent and implementation.
- Tasks/handoffs link out to code tools and trackers. Code stays in code tools.

## 4. Signature features at a glance

| Signature               | Plain meaning                                                                     | Home file      |
| ----------------------- | --------------------------------------------------------------------------------- | -------------- |
| Product Impact Graph    | Change one requirement, see all affected docs/diagrams/tasks/milestones/decisions | `05-...md` §12 |
| Living Canvas           | Diagram cards show live requirement status. Changes flag cards                    | `04-...md` §6  |
| Living Documents        | Doc detects outdated cited fact, proposes update, no silent rewrite               | `04-...md` §7  |
| Product Branches        | Try `mvp-low-cost` vs `mvp-premium` in parallel, merge approved decisions only    | `06-...md` §18 |
| Product Diff            | Compare two product versions: requirements, roadmap, decisions                    | `06-...md` §18 |
| Artifact Lineage        | Trace any artifact back to exact evidence + decisions that made it                | `06-...md` §18 |
| Agent Sandbox           | Agents experiment on drafts. Approved product info untouched until approval       | `02-...md` §2  |
| Challenge Mode          | AI red-team tries to disprove concept with evidence                               | `03-...md` §5  |
| Research Evidence Board | Separates verified / interpretation / assumption / open question                  | `03-...md` §4  |

## 5. How to read this pack

- Feature numbers 1–353 are stable IDs from team input. Keep them in specs, tickets, tests.
- `02` Brain + Agents. `03` Research, Ideation, Strategy. `04` Canvas, Documents, Presentations. `05` Requirements, Roadmap, Execution, Decisions, Analytics. `06` IDE shell, Collaboration, Integrations, Platform, 5 additions, build order, stages 0–12.
- Priority tags: **P0** = first vertical slice must prove it. **P1** = next. No tag here means long-term inventory.
- 353 capabilities ≠ 353 separate builds. Many share engines (Brain, agent runtime, artifact render). Build engines once, features follow (file 06 §19).

## 6. Honest status

- Inherited evidence: fragmentation, unused evidence, trace rarity, no-PM craft gap (`../01-empathize/`).
- Not yet proven: gaps vs live rivals, willingness to pay, Branches/Lineage value in real use. Stage 0 tests these (file 06 §20, `../05-onesource-v2/07-gaps-and-validation.md` H1–H8 carry over).
- No build, no architecture lock until Stage 0–2 gates pass.

---

Next: `02-product-brain-and-agents.md` (§2 Agents, §3 Brain).

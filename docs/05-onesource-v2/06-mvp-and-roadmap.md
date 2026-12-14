# OneSource PM v2 — MVP and Roadmap

Vision is complete. Build order is narrow.
**Do not build all 12 modules at once.** Start with one complete workflow that proves the signature promise.

Plain words:

- MVP = smallest real version proving core value.
- Vertical slice = thin path through many modules, not deep build of one module.
- Phase gate = pass bar. Fail = fix or stop, do not march on.

---

## 1. MVP workflow (one chain)

Messy research → Product definition → Visual flow → Requirements → Roadmap → Tasks → Change impact

User steps:

1. Create product workspace.
2. Import notes and research.
3. Chat with context-aware Copilot (cited).
4. Generate and edit product brief (Document Studio lite).
5. Create editable user-flow diagram (Canvas lite, linked).
6. Convert approved requirements into tasks.
7. Create simple Now / Next / Later roadmap.
8. Connect sources, requirements, tasks in Brain.
9. Modify a requirement.
10. Preview affected artifacts (Impact Graph list). Approve updates.
11. Generate stakeholder summary.
12. Review product history (Time Travel lite).

Modules touched thinly: M1, M2-lite, M3-lite, M4-lite, M6, M7-lite, M8-lite, M9-core, M10-lite. Modules 5, 11, 12 stay stub/minimal in MVP.

## 2. MVP success criteria (targets to test, NOT benchmarks)

- New user creates meaningful workspace in under 5 minutes.
- User traces any requirement back to evidence in clicks, no hunting.
- Requirement change correctly identifies directly linked tasks/artifacts. (Test set: known links, measure misses/extras.)
- AI never silently changes approved decisions. Zero tolerance in tests.
- User reviews and approves suggested updates before apply. Flow always offered.
- At least 4 of 5 prototype testers grasp core value without long explanation.

Kill/loop-back rule from v1 Define still applies: if timed rebuild vs current tools shows no gain, or testers miss To-confirm/trust flags, return to Empathize. Bars in `../02-define/03-scope-metrics-risks.md`.

## 3. Seven phases

| Phase                | Goal                       | Major deliverables                                                    |
| -------------------- | -------------------------- | --------------------------------------------------------------------- |
| 0 Validation         | Prove core problem         | Interviews, competitor live tests, interactive prototype              |
| 1 Foundation         | Establish Product Brain    | Workspaces, entities, relationships, version/event history            |
| 2 AI-Native Core     | Cursor-like experience     | Copilot chat/modes, contextual editing, Document Studio               |
| 3 Visual Studio      | Visual product development | AI Canvas, diagram kinds, linked visual elements                      |
| 4 Planning+Execution | Strategy to delivery       | Requirements full, roadmap studio, tasks, handoffs, 1 tracker push    |
| 5 Intelligence       | Changes understandable     | Impact Graph full, decision intelligence, approvals, Time Travel      |
| 6 Connected Platform | Real teams at scale        | Integrations, collaboration depth, analytics connect, agent workflows |

Phases are capability order. Thin vertical slices may cross modules early (MVP workflow above) before any module is "complete."

Hackathon slice mapping: v1 Phase 0 demo (note→spec→tasks→deck→linked edit) becomes inside Phase 0–2 proof. Signature demo upgrades to: remove feature → impact preview → approve. Keep v1 90-sec script in `../03-ideate/04-complete-idea-explained.md` as fallback demo.

## 4. Long-term high-end features (after MVP proof)

| Feature                          | Enables                                                                |
| -------------------------------- | ---------------------------------------------------------------------- |
| Product Memory                   | Persistent understanding across months of decisions (= Brain maturity) |
| AI Research Agents               | Delegated competitor/market investigations with cited reports          |
| Product Impact Graph             | Visual dependencies + change consequences (Module 9)                   |
| Living Canvas                    | Diagrams bound to live requirements (Module 2)                         |
| Product Time Travel              | Historical state reconstruction (Module 9)                             |
| Strategy Consistency AI          | Goal vs execution conflicts (Module 5)                                 |
| Roadmap Scenario Simulator       | Plan compare under stated assumptions (Module 7)                       |
| Product Review Agent             | Critique requirements, evidence, scope (Modules 4/6)                   |
| Stakeholder AI                   | Audience-tailored communication (Module 10)                            |
| Decision-to-Outcome Intelligence | Decisions traced to measured results (Module 11)                       |
| Custom PM Agents                 | Specialized discovery/planning/review workflows (Module 1)             |
| Workspace Automation             | Review workflows triggered by important changes (Module 12)            |

Explicit non-goal: autonomous product management. AI accelerates analysis and execution. Judgment, customer understanding, accountability stay human.

## 5. Sequencing rules

1. Phase 0 evidence before Foundation spend.
2. Event history/versioning in Phase 1. Retrofitting Time Travel later is costly.
3. Impact preview (Module 9 core list) inside MVP, before Graph visual polish.
4. One tracker one-way push before two-way sync. Sync state + drift proposal always.
5. Enterprise/platform depth (Module 12) only on paid demand + retention signals.
6. New feature requests enter by pain trace. No trace → parked list.

## 6. Next actions after this pack

1. User confirms v2 lock or edits (especially Brain granularity, file 02 §10).
2. Phase 0 validation pack: interview script reuse (`../01-empathize/04-interview-guide.md`), HiFred live check, timed rebuild, trust probe.
3. Prototype: Brain entity draft v1, MVP screens (6 areas lite), sample healthcare-clinic data pack (typed example, labelled sample), impact-flow test script.
4. Then Foundation build. No code in Ideate stage per team process.

---

-companion: `07-gaps-and-validation.md` for unknowns.

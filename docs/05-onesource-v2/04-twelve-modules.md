# OneSource PM v2 — Twelve Modules (Complete Feature Blueprint)

All modules operate on one Product Brain (`02-product-brain.md`). No module owns private copies of facts.
Priority tags: **MVP** = first real MVP workflow (file 06). **Later** = phased after MVP proves value. Advanced = long-term only on demand.

Read with `03-workspace-and-copilot.md` for modes. Module 1 = copilot. Module 9 = differentiation core.

---

## Module 1 — AI Product Copilot

Cursor-like interaction layer. Detail in file 03.

- Context chat, Agent/Ask/Plan/Edit modes, inline AI editing, command palette, context selection, change preview, activity history.
- Inline actions: improve clarity, find missing requirements, rewrite for executives, add acceptance criteria, flag assumptions, compare alternatives.
- Advanced: multi-agent research, custom workflows, background jobs, reusable commands, model selection, AI cost visibility.
- Principle: AI proposes. Humans decide.

## Module 2 — AI Infinite Canvas

Whiteboard + diagram editor + AI strategist. Visual interface to Brain, not just drawing.

- Infinite workspace: notes, shapes, images, docs, research/feature/decision cards, roadmap blocks.
- Natural-language diagrams: "Create user journey for patient booking." Generates editable diagram.
- Diagram kinds: journey maps, user flows, flowcharts, mind maps, architecture, dependency diagrams, experience/service maps, opportunity-solution trees, ecosystem/stakeholder maps, decision trees, process diagrams, SWOT, impact-effort.
- AI assistant on selection: group problems into themes. Turn flow into requirements doc.
- Bidirectional links: element references real requirement. Requirement change flags element for review.
- Conversions: mind map → feature hierarchy. Journey → stories. Flowchart → process requirements. Opportunity tree → opportunities. Feature map → roadmap candidates.
- Collaborate: multiplayer, comments, mentions, history, presentation mode, export PNG/SVG/PDF.
- **Living Canvas differentiator:** requirement card shows status, evidence, owner, dependencies.

Priority: MVP includes one editable user-flow linked to requirements. Full diagram zoo later.

## Module 3 — Intelligent Document Studio

AI-native documentation. Documents reference Brain entities (file 02 §7).

- Types — Product: PRD, feature spec, brief. Strategy: vision, positioning. Research: interview summary, competitor analysis. Discovery: problem statement, opportunity assessment. Design: UX brief, journey, design requirements. Engineering: handoff, acceptance criteria. Planning: release/milestone plan. Business: business case, executive proposal. Communication: weekly update, release notes. Analysis: experiment report, retrospective.
- Editor: rich text, AI generation, templates, inline AI, tables, embedded diagrams, linked requirements, comments, history, compare versions, approval workflows, quality checks, evidence citations.
- Export: DOCX, PDF, Markdown. Custom templates.
- **Living Documents:** fact change → highlight + suggested update → accept/reject/edit. Never silent rewrite.

Priority: MVP = product brief with citations + linked requirements. Full type library phased.

## Module 4 — Research and Discovery Intelligence

Support real discovery, not only document production.

- Repository: interviews, surveys, feedback, competitor/market research, personas, jobs-to-be-done, problems, opportunities.
- AI assistant: summarize interviews, extract pains, find themes, compare competitors, find contradictory evidence, generate research questions, flag unsupported assumptions.
- Evidence: every insight links to original source. Synthesis separates observation from interpretation. Example: 15 interviews → onboarding themes with references.
- Advanced: clustering, opportunity scoring, competitor monitoring, transcript analysis, gap detection, hypothesis tracking, experiment recommendations.
- Provenance: external research keeps URL, retrieval date, context.

Priority: MVP = import notes/transcripts, themes with citations. Monitoring/clustering later.

## Module 5 — Product Strategy Studio

Connect research to decisions.

- Builders: vision, mission, positioning, target customer, value proposition canvas, business model canvas, opportunity assessment, goals, North Star metric, OKRs, strategic themes, differentiation.
- Frameworks: RICE, ICE, MoSCoW, Kano, value vs effort, impact vs confidence.
- AI suggests scores. Estimated inputs labelled estimated, never measured.
- **Strategy Consistency Checker:** "Roadmap prioritizes enterprise permissions; strategy targets 5-person startups." Flags conflict, links both objects.

Priority: MVP = goals + prioritization fields linked to requirements. Canvases/checker phased.

## Module 6 — Requirements and Feature Management

Ideas become buildable definitions.

- Hierarchy: epics/features → stories → functional + nonfunctional requirements → acceptance criteria.
- Manage scope, dependencies, constraints, assumptions, open questions. Approval + versioning + traceability.
- AI: generate stories from research, flag vague, detect duplicates, suggest edge cases, generate acceptance criteria, find conflicts, check completeness.
- **Requirement Impact Analysis:** change requirement → list affected tasks, designs, decisions, milestones.

Priority: MVP core. This module + Module 9 prove traceability.

## Module 7 — Intelligent Roadmap Studio

Visual planning over Brain objects.

- Views: Now/Next/Later, timeline, quarterly, release, goal-based, feature, dependency, kanban, Gantt-style.
- Plan: drag-drop, milestones, dependencies, release planning, capacity assumptions, assignments, priority scoring, status, sharing, executive view, export.
- AI: roadmap generator from scope, dependency analysis, conflict detection (dates/capacity/deps).
- **Scenario Simulator:** compare plans under explicit assumptions. Example: A) 4 engineers/8 weeks. B) 3 engineers/12 weeks. C) cut scope to onboarding. Explains trade-offs, invents no certainty.

Priority: MVP = Now/Next/Later + milestones + dependencies flag. Simulator later.

## Module 8 — Execution and Delivery Workspace

Connect planning to execution. Do not replace Linear/Jira on day one.

- Manage: tasks, kanban, sprint planning, backlog, dependencies, assignees, dates, priorities, blockers, progress, release checklist, engineering handoff.
- AI: PRD-to-task breakdown, acceptance criteria, dependency suggestions, missing-task detection, sprint summaries, blocker analysis, readiness reports.
- Integrations later: Linear, Jira, GitHub Issues, Azure DevOps, Asana.
- Rule: external system may stay task truth. OneSource tracks sync state. Never silently overwrite external changes. Drift warns, human resolves.

Priority: MVP = internal tasks from requirements + handoff. One-way push after. Two-way later.

## Module 9 — Decision Intelligence and Change Management ★ Core differentiation

Other modules are useful. This one makes connection valuable.

- Decision record: decision, alternatives, evidence, reasoning, maker, date, affected requirements, status, review conditions.
- Change flow: detect change → connected objects → rank impacts by severity + confidence → propose updates → approve → apply → history. (File 02 §9.)
- Features: decision log, change history, **Product Impact Graph**, dependency graph, conflict detection, stale warnings, approvals, before/after compare, reversal tracking, notifications, audit trail.
- **Product Time Travel:** "Scope 3 weeks ago?" "Why remove offline?" Reconstruct from versions/events, not summaries.
- Signature example: remove social login → auth requirement, login diagram, OAuth task, milestone, onboarding metric, superseding decision. Each inspectable before apply.

Priority: MVP must include impact preview on requirement change. Graph visualization matures later.

## Module 10 — Presentation and Communication Studio

Expands deck/update generator into full communication layer.

- Generate: decks, executive summaries, stakeholder reports, weekly/sprint updates, release announcements, launch briefs, handoffs, agendas, decision summaries.
- Decks for proposals, roadmap reviews, launches, investors, sprints, research.
- High-end: brand themes, editable slides, speaker notes, charts from verified data only, embedded diagrams, PPTX/PDF export, audience rewriting, change-aware flag ("deck cites old milestone").
- Rule from v1 kept: missing facts flagged, never fabricated. Example prompt: 6-slide exec deck on MVP, priorities, risks, milestones.

Priority: MVP = stakeholder summary + simple deck render. PPTX polish later.

## Module 11 — Product Analytics and Learning

Close the loop: did decisions work?

- Define success metrics, track KPIs, experiments, hypotheses, launch/outcome reviews, feedback loops, adoption, retrospectives, learning history.
- Integrations later: PostHog, Mixpanel, Amplitude, Google Analytics, Clarity.
- AI: compare outcome vs target, summarize experiments, flag unexpected changes, connect feedback to shipped features, recommend follow-up investigation.
- **Decision-to-Outcome Traceability:** Research → Decision → Requirement → Release → Metric → Learning. Report observed relationships. Never auto-claim causation.

Priority: MVP = metric definition + review prompt only. Connects later.

## Module 12 — Collaboration, Integrations, Platform

Personal workspace → team product. Later phases (file 06).

- Collaboration: team workspaces, shared projects, comments, mentions, reviews, approvals, activity feed, notifications, role permissions, guests, shareable views.
- Integrations: Drive/Notion/SharePoint; Slack/Teams; Jira/Linear/Azure; Figma; GitHub/GitLab; PostHog/Mixpanel; Meet/Teams meetings; Zapier/Make automation.
- Platform: public API, webhooks, MCP connectivity, custom agent workflows, workspace templates, import/export, retention controls, audit logs, enterprise SSO, AI model configuration.

Priority: MVP = share view + basic roles. Rest phased by demand. No enterprise build before retention signals.

## Module cross-map (lifecycle → modules)

Discover/Understand = M4. Ideate = M2+M4. Validate = M4+M11. Strategize = M5. Define = M3+M6. Design = M2+M3. Plan = M7. Execute = M8. Communicate = M10. Measure/Improve = M11+M9. Copilot M1 and Platform M12 serve all stages.

---

Next: `05-architecture.md`.

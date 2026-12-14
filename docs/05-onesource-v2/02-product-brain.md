# OneSource PM v2 — Product Brain (Core)

**Cursor understands a codebase. OneSource understands a product.**
This file defines that memory system. Build this right, features stay coherent. Build it loose, product becomes 12 disconnected generators.

Plain words:

- Entity = one tracked thing in brain: a requirement, a decision, a research note.
- Link = relation between entities. Example: Requirement R1 comes from Evidence E4.
- Version = saved past state of an entity. Lets us answer "what was true 3 weeks ago?"

Status tags in this pack: Verified idea from team input / Hypothesis / Candidate tech (not locked).

---

## 1. What Brain is

Brain is a **structured, versioned product model** with search and explicit links.
It is NOT only chatbot memory. It is NOT only a vector database.
Vector search helps find text. It does not hold truth, owners, status, or history.

Brain answers four questions for every object:

1. What is it?
2. Where did it come from? (sources)
3. What does it affect? (links)
4. What was it before? (versions)

## 2. Knowledge domains

| Domain           | Brain understands                             | Example objects              |
| ---------------- | --------------------------------------------- | ---------------------------- |
| Product identity | Vision, mission, target audience              | Vision, persona              |
| Research         | Interviews, feedback, competitors, market     | Source, insight, competitor  |
| Strategy         | Goals, positioning, opportunities, priorities | Goal, opportunity            |
| Requirements     | Features, constraints, acceptance criteria    | Feature, requirement, story  |
| Design           | User flows, diagrams, wireframes              | Flow, diagram element        |
| Decisions        | What was decided, why, by whom                | Decision                     |
| Planning         | Roadmaps, milestones, dependencies            | Milestone, roadmap item      |
| Execution        | Tasks, owners, blockers, progress             | Task, release                |
| Outcomes         | Metrics, experiments, results                 | Metric, experiment, learning |
| History          | Changes, versions, approvals                  | Event, version               |

Traceability chain target:
Research → Decision → Requirement → Release → Metric → Learning.
Each arrow is a stored link, not an AI guess at query time.

## 3. Every object carries the same fields

Required on every brain entity:

- **Unique identity:** stable id. Renames never break links.
- **Source references:** ids of sources, or empty = To confirm.
- **Relationships:** typed links (depends on, derived from, affects, supersedes).
- **Version history:** snapshots + change events.
- **Ownership:** owner user/team.
- **Status:** draft / proposed / approved / done / deprecated.
- **Confidence or verification state:** Linked / To confirm / Confirmed-by-human (+ who, when). Estimated input vs measured evidence must stay separate.

Optional by type: dates, priority scores + score inputs, external ids (Linear/Jira), review date.

## 4. Entity catalog (first model draft)

Grouping only. Fields expand in Prototype.

- **Workspace** {id, name, members, plan}
- **Project/Product** {id, workspaceId, name, vision, audience, status}
- **Source** {id, projectId, kind: note|transcript|web|metric-file, text, url, retrievedAt, originLabel, author}
- **Insight/Theme** {id, text, sourceIds[], kind: observation|interpretation}
- **Problem/Opportunity** {id, text, evidenceIds[], scoreInputs, status}
- **Hypothesis** {id, statement, testPlan, status, result}
- **Goal/Strategy** {id, text, metricId?, owner}
- **Feature** {id, name, description, parentId(epic)}
- **Requirement** {id, featureId, text, acceptanceCriteria[], sourceIds[], status, verification}
- **UserStory** {id, requirementId?, text, priority}
- **Diagram/Flow** {id, kind: journey|flow|mindmap|arch.., elements[{entityRef?}]}
- **Decision** {id, title, options[], evidenceIds[], reasoning, decidedBy, decidedAt, affectedIds[], status, reviewAt, supersededById?}
- **RoadmapItem/Milestone** {id, requirementIds[], dates, capacityAssumptions, status}
- **Task** {id, requirementId?, claimText, ownerId, due, status, externalId?, externalUrl?, syncState}
- **Metric** {id, name, definition, valueSource: measured|estimated|none, target, reviewAt}
- **Experiment** {id, hypothesisId, result, learning}
- **Event/Version** {id, entityId, actor, action, before, after, at, approvedBy?}
- **Artifact/View** {id, kind: doc|deck|update|roadmap-view, rendersFromIds[], exportSnapshot?}

IDs in export snapshots keep Brain link + snapshot time. Snapshot never becomes master.

## 5. Link types (keep small, typed)

- `derivedFrom` — requirement from evidence/insight.
- `dependsOn` — task/milestone needs other done first.
- `affects` — change in A may impact B. (Impact Graph input.)
- `supersedes` — new decision replaces old.
- `measuredBy` — feature/goal linked to metric.
- `visualizes` — canvas element shows entity.
- `implements` — task implements requirement.
- `updatedBy` — task delivered through external tracker.

Rule: untyped "related" links are debt. Add type or do not link.

## 6. Trust rules inside Brain

1. Empty sources → verification = To confirm. UI must show it.
2. AI-generated text enters as Proposal. Human approval → Approved. Log actor + time.
3. Estimated scores (RICE etc.) store inputs + estimator. Never present as measured.
4. External facts store URL + retrieval date verbatim.
5. Observations vs interpretations stay separate fields. AI summary must label which.
6. No entity is deleted silently. Deprecated + superseded-by link keeps history.

## 7. Authoritative facts vs free writing

Practical split (team proposal, adopt):

- **Structured entities** hold authoritative facts: scope, status, owner, dates, sources.
- **Rich documents** hold human explanation around those facts.
- Documents reference entities by id. When fact changes, document shows review flag: "This section cites older date. Review suggested update."
- User can accept, reject, or edit proposal. Document never rewrites itself silently.

This freedom matters: not every artifact should be fully generated. Users write, design, customize without overwrite fear.

## 8. History powers two signature answers

- **Product Time Travel:** "What did scope look like 3 weeks ago?" → reconstruct from versions/events, not AI summary.
- **Why questions:** "Why did we remove offline?" → Decision entity + superseded chain + evidence.

These need event log from day one of Foundation phase. Retrofit is painful. Phase order in file 06 protects this.

## 9. Change Intelligence flow (Brain operation)

1. Detect changed entity.
2. Walk typed links directly connected.
3. Rank impacts by severity + confidence (show reasoning inputs).
4. Generate proposed updates per affected artifact.
5. Human reviews each proposal.
6. Apply approved only. Record event with before/after.

Example: remove appointment reminders →
PRD section, 3 stories, 2 milestones, 1 diagram, 1 metric, 1 decision note. (File 01.)

## 10. Open model questions for Prototype stage

- Granularity: feature vs requirement vs story — one hierarchy or flexible types?
- Versioning cost: snapshot whole project per change vs per entity diff?
- Confidence model: 3 states enough, or evidence strength levels?
- Canvas element without entityRef: allowed as draft, flagged until linked?
- External tracker as truth for tasks: Brain tract syncState, never silent overwrite (file 04, Module 8).
- Search: keyword + semantic over sources; Brain objects filtered by status/owner.

Do not lock these in Ideate. Prototype tests with real workflows decide.

---

Next: `03-workspace-and-copilot.md`.

OneSource PM: Stage 3.8, AI Requirements Management Studio
Complete End-to-End Feature Development Blueprint

Project: OneSource PM
Product: AI-Native Product Development IDE
Stage: 3, Feature-by-Feature Development
Feature: 3.8, Requirements Management
Previous Feature: 3.7, AI Ideation & Innovation Studio
Next Feature: 3.9, Intelligent Roadmap Studio
Status: Planned, implementation pending

Bhuwan, we're now building the feature that transforms product ideas, research, and decisions into clear, structured, testable, and traceable product requirements.

This is one of the most important connections in OneSource.

We've already designed the systems for research, ideation, documents, AI agents, and the Product Brain. Requirements Management will connect those capabilities to actual product execution.

Our goal is not to build another Jira-style issue tracker.

We're building an AI-native Requirements Studio where humans and agents can define what a product must do, understand why each requirement exists, identify dependencies, detect conflicts, and safely manage changes throughout the product lifecycle.

1. What We're Building

Imagine working on a healthcare appointment-booking product.

You tell OneSource:

"Analyze our approved product concept, customer research, and existing PRD. Generate complete MVP requirements, identify missing functionality, and organize everything into features and user stories."

OneSource should:

Retrieve the approved product concept.
Analyze relevant research and customer problems.
Read the existing PRD.
Identify product goals and constraints.
Extract existing requirements.
Identify duplicate or conflicting requirements.
Generate missing requirement candidates.
Organize requirements into features and epics.
Generate user stories and acceptance criteria.
Identify dependencies and edge cases.
Link requirements to supporting evidence.
Highlight assumptions and unresolved questions.
Present a reviewable requirements specification.
Allow users to approve individual requirements.
Synchronize approved changes with the Product Brain.
Make requirements available to the Roadmap and Task Management Studios.

Later, if a requirement changes, OneSource should identify the potentially affected documents, diagrams, decisions, roadmap items, and tasks.

Signature capability: Living Requirements

Requirements are not isolated text. They are connected, versioned product entities that remain traceable from original evidence through implementation and outcomes.

2. Core Requirements Studio Experience

The studio will support six primary workflows.

Workflow Purpose
Capture Collect requirements from ideas, research, documents, and conversations
Define Create structured, testable requirements
Organize Build feature hierarchies and requirement groups
Analyze Identify gaps, conflicts, duplicates, and dependencies
Review Validate and approve proposed requirements
Evolve Manage revisions and understand downstream impacts

All six workflows will reuse the existing OneSource Agent Runtime.

AI interaction modes

Ask Mode

Explain a requirement.
Find supporting research.
Identify related requirements.
Explain previous changes.
Answer questions about scope.

Plan Mode

Propose requirement structures.
Plan requirement decomposition.
Identify missing information.
Prepare change proposals.
Recommend validation steps.

Agent Mode

Generate requirement drafts.
Extract requirements from documents.
Create acceptance criteria.
Identify duplicates.
Suggest dependencies.
Propose changes.
Create downstream artifact candidates.

Critical rule: AI-generated requirements remain proposals until accepted through the appropriate workflow.

3. Technical Architecture

We will enhance the existing OneSource modular monolith.

Component Responsibility
Requirements Domain Requirements, features, stories, criteria
Product Brain Canonical knowledge and relationships
AI Agent Runtime Generation, analysis, and modifications
Research Agent Supporting customer and market evidence
Ideation Studio Approved concepts and product opportunities
Document Studio PRDs and specifications
AI Canvas User flows and dependency diagrams
Artifact Engine Versions and structured artifacts
Relationship Engine Dependencies and traceability
Change Engine Diffs and impact analysis
Workflow Engine Reviews and approvals
Event System Change notifications and synchronization
IDE Workspace Requirements editing experience
Architectural decision

Requirements must be first-class structured entities in the Product Brain.

A PRD can contain a requirement, but the PRD must not become the only authoritative location where that requirement exists.

For example:

REQ-001: Users can book appointments

This requirement should have a stable identity.

It may appear in:

A PRD.
A user-flow diagram.
A roadmap.
An engineering handoff.
A task.
A stakeholder presentation.

All these references point to the same canonical requirement.

4. Complete Stage 3.8 Roadmap

We'll divide Requirements Management into 22 subphases.

Subphase Name Primary deliverable
3.8.1 Requirements Architecture Domain and integration contracts
3.8.2 Requirements Data Model Structured requirement entities
3.8.3 Requirements Studio UI Native IDE workspace
3.8.4 Requirements Capture & Import Multi-source requirement ingestion
3.8.5 AI Requirements Generation Context-aware requirement drafts
3.8.6 Requirements Hierarchy Features, epics, stories, criteria
3.8.7 Requirements Editor Structured editing experience
3.8.8 Acceptance Criteria Engine Testable completion conditions
3.8.9 Requirements Quality Intelligence Clarity and completeness analysis
3.8.10 Duplicate & Conflict Detection Consistency checking
3.8.11 Dependency Management Requirement relationships
3.8.12 Evidence & Traceability Source-backed requirements
3.8.13 Scope & Prioritization MVP boundaries and priorities
3.8.14 AI Agent Requirements Operations Multi-step requirements workflows
3.8.15 Requirements Review & Approval Human-controlled lifecycle
3.8.16 Versioning & Change Management Requirement history and diffs
3.8.17 Impact Analysis & Living Requirements Downstream change intelligence
3.8.18 Cross-Studio Integration Documents, Canvas, Ideation, Research
3.8.19 Requirements Export & Handoff Specifications and engineering handoffs
3.8.20 Collaboration & Advanced UX Team review and productivity
3.8.21 Security, Performance & Reliability Production hardening
3.8.22 End-to-End Validation Complete feature verification

Development method: Implement → Integrate → Test → Validate → Complete.

5. Subphase 3.8.1: Requirements Architecture
   Objective

Define the Requirements Studio architecture and its boundaries.

Implementation units

3.8.1.1: Audit existing platform

Review:

Product Brain entity schemas.
Relationship Engine.
Artifact Engine.
Agent Runtime.
Approval Engine.
Event System.
Document Studio.
Ideation Studio.

3.8.1.2: Define requirements ownership

The Requirements Domain owns:

Requirement-specific business rules.
Requirement lifecycle.
Requirement validation.
Requirement hierarchy.
Acceptance criteria.
Requirement quality checks.

The Product Brain owns:

Canonical entity identity.
Knowledge relationships.
Evidence references.
Cross-domain retrieval.

3.8.1.3: Define service contracts

interface RequirementsService {
create(
input: CreateRequirementInput
): Promise<Requirement>;

get(id: string): Promise<Requirement>;

update(
id: string,
input: UpdateRequirementInput
): Promise<Requirement>;

analyze(
id: string
): Promise<RequirementAnalysis>;

getDependencies(
id: string
): Promise<RequirementDependency[]>;

getHistory(
id: string
): Promise<RequirementRevision[]>;

proposeChange(
id: string,
input: RequirementChangeInput
): Promise<ChangeProposal>;
}

Production service methods must receive authenticated authorization context and expected entity versions.

3.8.1.4: Define events

requirement.created
requirement.updated
requirement.submitted
requirement.approved
requirement.rejected
requirement.superseded
requirement.archived
requirement.dependency.changed

3.8.1.5: Define integration contracts

Requirements Studio must expose reusable APIs for future Roadmap and Task Management features.

Acceptance gate

The requirements architecture integrates with the existing Product Brain and does not duplicate its canonical entity or versioning systems.

6. Subphase 3.8.2: Requirements Data Model
   Objective

Create a comprehensive, structured requirements model.

Requirement categories
Type Purpose
Business Requirement Business outcome or constraint
User Requirement User need or expected capability
Functional Requirement Specific system behavior
Nonfunctional Requirement Quality, performance, security, reliability
Technical Constraint Technology or implementation restriction
Compliance Requirement Applicable regulatory or policy obligation
Integration Requirement External system interaction
Data Requirement Data collection, processing, storage, or retention
Core requirement schema
interface Requirement {
id: string;
key: string;

workspaceId: string;
projectId: string;

title: string;
description: string;

type: RequirementType;
status: RequirementStatus;
priority: RequirementPriority;

parentId?: string;

acceptanceCriteria: AcceptanceCriterion[];

sourceIds: string[];
dependencyIds: string[];

ownerId?: string;

version: number;

createdAt: string;
updatedAt: string;
}

This is a conceptual contract. Production schemas should use validated types and relationship tables rather than unrestricted arrays.

Additional metadata

Support:

Business objective.
Target user.
Rationale.
Scope classification.
Release target.
Risk level.
Verification method.
Approval status.
Created by.
Updated by.
Last reviewed date.
Requirement identifiers

Use stable, human-readable keys:

REQ-001
REQ-002
REQ-003

Keys must remain stable across edits.

Internal UUIDs remain the primary database identifiers.

Acceptance gate

Requirements can be created, retrieved, updated, and versioned without losing their identity or relationships.

7. Subphase 3.8.3: Requirements Studio UI
   Objective

Create a high-end Requirements Studio inside the OneSource IDE.

Main layout

Left: Requirements Explorer

Product areas.
Features.
Epics.
Requirements.
User stories.
Archived requirements.

Center: Requirements Workbench

Requirements table.
Requirement detail editor.
Hierarchy view.
Dependency view.
Quality analysis.
Review queue.

Right: AI Requirements Assistant

Generate requirements.
Analyze selected requirements.
Suggest acceptance criteria.
Identify gaps.
Propose changes.
Main views
Requirements List.
Requirement Detail.
Hierarchy.
Dependencies.
Traceability.
Quality Review.
Change History.
Features
Search.
Filtering.
Sorting.
Grouping.
Bulk selection.
Column customization.
Saved views.
Keyboard shortcuts.
Context menus.
Acceptance gate

Users can navigate, create, edit, and inspect requirements without leaving the IDE.

8. Subphase 3.8.4: Requirements Capture & Import
   Objective

Collect requirements from existing product information.

Supported sources
Raw notes.
Customer research.
Product concepts.
PRDs.
Meeting transcripts.
AI conversations.
Canvas diagrams.
Existing requirement files.
Ingestion workflow
Select source.
Extract candidate requirements.
Identify source locations.
Classify requirement types.
Detect possible duplicates.
Display review queue.
Allow edits.
Confirm selected candidates.
Create structured requirements.
Preserve source relationships.
Important behavior

The system must distinguish:

Explicitly stated requirements.
AI-inferred requirements.
Suggested improvements.
Unresolved questions.
Acceptance gate

Requirements can be extracted from a PRD without duplicating existing canonical requirements or losing source references.

9. Subphase 3.8.5: AI Requirements Generation
   Objective

Generate complete requirement candidates using product context.

Example

User:

"Generate MVP requirements for our healthcare appointment-booking product."

The AI should:

Retrieve approved product goals.
Read the selected product concept.
Analyze relevant research.
Identify existing requirements.
Determine MVP boundaries.
Generate functional requirements.
Suggest relevant nonfunctional requirements.
Identify integration requirements.
Generate acceptance criteria.
Highlight missing decisions.
Present a structured review.
Generation modes
From product idea.
From approved concept.
From research.
From PRD.
From diagram.
From feature description.
From selected requirements.
Reliability rules
Do not invent regulatory obligations.
Do not fabricate performance targets.
Do not silently assume product scope.
Mark inferred requirements as proposals.
Preserve evidence references.
Acceptance gate

Generated requirements are structured, editable, nonduplicative, and clearly distinguish evidence from assumptions.

10. Subphase 3.8.6: Requirements Hierarchy
    Objective

Organize requirements into understandable product structures.

Recommended hierarchy
Product
|
+-- Product Area
|
+-- Feature
|
+-- Epic
|
+-- User Story
|
+-- Acceptance Criteria

Functional and nonfunctional requirements may also relate across multiple levels.

Features
Parent-child relationships.
Hierarchy navigation.
Drag-and-drop organization.
Requirement grouping.
Feature grouping.
Epic management.
Story decomposition.
Cross-feature relationships.
Hierarchy validation.
Important rule

A dependency is not the same as a parent-child relationship.

Keep hierarchical containment separate from cross-entity dependencies.

Acceptance gate

Users can reorganize requirements while preserving valid relationships and preventing hierarchy cycles.

11. Subphase 3.8.7: Requirements Editor
    Objective

Provide a structured, professional requirements editing experience.

Fields
Title.
Description.
Requirement type.
Priority.
Status.
Scope.
Owner.
Rationale.
Acceptance criteria.
Dependencies.
Evidence.
Constraints.
Open questions.
Editing features
Inline editing.
Rich-text descriptions.
Autosave.
Version conflict handling.
Field validation.
AI suggestions.
Bulk editing.
Undo/redo.
Keyboard shortcuts.
AI inline actions
Clarify requirement.
Make testable.
Split requirement.
Merge duplicates.
Generate edge cases.
Identify assumptions.
Rewrite as user story.
Generate acceptance criteria.
Acceptance gate

Users can edit requirements without losing structured fields, relationships, or version history.

12. Subphase 3.8.8: Acceptance Criteria Engine
    Objective

Convert requirements into objectively verifiable completion conditions.

Supported formats

Given / When / Then

Example:

Given a patient has selected an available appointment,

When the patient confirms the booking,

Then the system creates the appointment
and displays a confirmation.

Checklist

Example:

Booking is persisted.
Confirmation is displayed.
Duplicate submissions are handled.
Unavailable slots cannot be booked.
Features
AI criteria generation.
Manual editing.
Testability analysis.
Edge-case suggestions.
Criteria grouping.
Verification method.
Criteria status.
Test-case export.
Important distinction

Acceptance criteria describe expected behavior.

They do not prove implementation has passed testing.

Acceptance gate

Every approved functional requirement has relevant, testable acceptance criteria or an explicitly recorded exception.

13. Subphase 3.8.9: Requirements Quality Intelligence
    Objective

Identify weak or incomplete requirements.

Quality dimensions
Dimension Check
Clarity Is the behavior understandable?
Completeness Are essential conditions missing?
Testability Can completion be verified?
Consistency Does it contradict other requirements?
Feasibility Are important constraints considered?
Traceability Is the rationale or evidence available?
Atomicity Does it combine unrelated behaviors?
Scope Is inclusion or exclusion clear?
Ambiguity Are subjective terms undefined?
Example

Weak requirement:

"The application should be very fast."

Suggested improvement:

"Define the target response time, operation, load conditions, and measurement method."

The AI should not invent a 200 ms requirement unless the user explicitly chooses it.

Features
Requirement critique.
Missing-field detection.
Ambiguity warnings.
Testability suggestions.
Quality review reports.
Batch analysis.
Issue resolution tracking.
Acceptance gate

The system detects seeded ambiguous and incomplete requirements and produces actionable explanations.

14. Subphase 3.8.10: Duplicate & Conflict Detection
    Objective

Identify overlapping and contradictory requirements.

Duplicate detection

Combine:

Exact matching.
Semantic similarity.
Entity relationships.
AI-assisted comparison.
Conflict detection

Identify potential conflicts involving:

Behavior.
Scope.
Performance.
Security.
Data handling.
Integrations.
Dependencies.
Product decisions.
Example

Requirement A:

"Users must verify their email before accessing the dashboard."

Requirement B:

"Users can access the dashboard immediately after registration without verification."

OneSource flags a possible contradiction.

Review actions
Confirm duplicate.
Merge.
Keep separate.
Mark intentional difference.
Resolve conflict.
Dismiss suggestion.
Acceptance gate

The system detects known conflicts while preserving user control over resolution.

15. Subphase 3.8.11: Dependency Management
    Objective

Track relationships between requirements.

Dependency types
DEPENDS_ON
BLOCKS
RELATES_TO
CONFLICTS_WITH
REFINES
SUPERSEDES
IMPLEMENTS

Features
Add dependency.
Remove dependency.
View upstream dependencies.
View downstream dependencies.
Detect cycles where invalid.
Identify blockers.
Dependency visualization.
Dependency impact analysis.
Example

REQ-014: Appointment Booking

Depends on:

REQ-003: User Authentication
REQ-008: Doctor Availability
REQ-011: Appointment Slot Management
Integration

Use the existing Product Brain Relationship Engine.

Acceptance gate

Dependency traversal returns correct relationships and prevents invalid dependency structures.

16. Subphase 3.8.12: Evidence & Traceability
    Objective

Connect every requirement to its origin and downstream implementation.

Traceability chain

Research → Insight → Opportunity → Decision → Requirement → Task → Release → Outcome

Not every requirement will initially have every link.

Missing links should be visible rather than fabricated.

Features
Source linking.
Evidence excerpts.
Decision references.
Requirement lineage.
Related document references.
Related diagram references.
Implementation links.
Traceability matrix.
Missing-link detection.
Traceability matrix
Requirement Evidence Decision Task Verification
REQ-001 Linked Approved Linked Pending
REQ-002 Missing Draft Not created Pending
REQ-003 Linked Approved Linked Verified
Acceptance gate

Users can trace a requirement to its recorded origin and identify missing downstream relationships.

17. Subphase 3.8.13: Scope & Prioritization
    Objective

Support deliberate MVP scope decisions.

Scope classifications
In scope.
Out of scope.
Candidate.
Deferred.
Under review.
Prioritization methods
MoSCoW.
RICE.
ICE.
Impact-effort.
Custom scoring.
Features
MVP scope board.
Priority fields.
Scope comparison.
Bulk prioritization.
Scope-change history.
Prioritization explanations.
Decision references.
Dependency warnings.
Example

If a high-priority requirement depends on an out-of-scope feature, OneSource should flag the inconsistency.

Acceptance gate

Users can define MVP scope and identify dependency conflicts before approving the requirements baseline.

18. Subphase 3.8.14: AI Agent Requirements Operations
    Objective

Enable AI agents to manage requirements through authorized tools.

Agent tools
requirement.search
requirement.read
requirement.create_draft
requirement.propose_update
requirement.generate_criteria
requirement.analyze_quality
requirement.detect_duplicates
requirement.detect_conflicts
requirement.get_dependencies
requirement.propose_relationship
requirement.request_review

Example

User:

"Analyze our PRD and create missing requirements for the appointment cancellation flow."

Agent:

Reads the PRD.
Retrieves existing requirements.
Identifies missing cancellation behaviors.
Generates requirement candidates.
Suggests acceptance criteria.
Links relevant evidence.
Presents proposed changes.
Safety
Ask Mode cannot modify requirements.
Plan Mode cannot apply changes.
Agent Mode creates drafts or proposals.
Protected changes require approval.
Every tool call is logged.
Acceptance gate

Agents can create and analyze requirements without directly modifying approved product state.

19. Subphase 3.8.15: Requirements Review & Approval
    Objective

Create a controlled requirements lifecycle.

Recommended states
DRAFT
SUBMITTED
IN_REVIEW
CHANGES_REQUESTED
APPROVED
SUPERSEDED
ARCHIVED

Features
Submit for review.
Assign reviewers.
Approve.
Reject or request changes.
Add review comments.
Record rationale.
Track approval history.
Review multiple requirements.
Create approved baselines.
Baseline concept

A requirements baseline represents an approved set of requirement versions at a particular point.

Example:

MVP Requirements Baseline v1.0

This becomes useful for release planning and change comparison.

Acceptance gate

Approved baselines are immutable snapshots, and later changes create new revisions rather than rewriting historical approvals.

20. Subphase 3.8.16: Versioning & Change Management
    Objective

Preserve the complete evolution of requirements.

Features
Immutable revisions.
Change history.
Field-level diffs.
Version comparison.
Restore previous revision.
Change reason.
Actor attribution.
Requirement supersession.
Baseline comparison.
Concurrent edit detection.
Example

Version 1:

"Users can book appointments up to 30 days ahead."

Version 2:

"Users can book appointments up to 14 days ahead."

OneSource records:

Changed field.
Previous value.
New value.
Actor.
Timestamp.
Reason, if supplied.
Related decision.
Acceptance gate

Requirement changes preserve historical state and cannot silently overwrite concurrent edits.

21. Subphase 3.8.17: Impact Analysis & Living Requirements
    Objective

Identify downstream consequences when requirements change.

This is one of the most important differentiators in OneSource.

Example

User changes:

REQ-014: Support Google and Microsoft login

To:

REQ-014: Support Microsoft login only

OneSource identifies potentially affected:

Authentication PRD.
Login user-flow diagram.
OAuth implementation tasks.
MVP roadmap milestone.
Related security requirements.
Approved authentication decision.
Impact workflow
Detect requirement change.
Generate structured diff.
Traverse relevant relationships.
Identify affected artifacts.
Classify direct and possible impacts.
Generate review suggestions.
Display impact preview.
Request approval.
Apply approved updates.
Record audit history.
Impact categories
Direct reference.
Dependency impact.
Potential contradiction.
Stale artifact.
Review required.
Critical rule

A requirement change must not silently rewrite approved documents, diagrams, roadmaps, or tasks.

Acceptance gate

Changing a requirement correctly identifies directly linked artifacts and produces reviewable updates without altering unrelated content.

22. Subphase 3.8.18: Cross-Studio Integration
    Objective

Make requirements work across OneSource.

Studio Integration
Research Studio Evidence-to-requirement conversion
Ideation Studio Concept-to-requirement conversion
Document Studio PRD requirements and linked references
AI Canvas User flows and requirement diagrams
Product Brain Canonical requirements and relationships
AI Chat Requirement analysis and editing
Decision Intelligence Approval rationale and history
Roadmap Studio Requirements-to-roadmap planning
Task Management Requirements-to-task execution
Important implementation boundary

Roadmap and Task Management integrations should expose stable contracts now.

Their full user-facing implementations belong to their respective feature stages.

Acceptance gate

A requirement created from an approved concept remains traceable to that concept and can be referenced in documents and diagrams.

23. Subphase 3.8.19: Requirements Export & Handoff
    Objective

Generate useful outputs for engineering and stakeholders.

Export formats
PDF.
DOCX.
Markdown.
CSV.
JSON.
Generated outputs
Requirements specification.
Feature specification.
User story collection.
Acceptance criteria checklist.
Traceability matrix.
Engineering handoff.
Requirements change report.
Approved baseline report.
Integration

Use Document Studio for formatted documents.

Use structured exports for machine-readable requirements.

Export requirements
Stable requirement IDs.
Current approved versions.
Scope.
Priority.
Acceptance criteria.
Dependencies.
Evidence references.
Approval status.
Acceptance gate

Exported specifications accurately reflect the selected requirement baseline and preserve identifiers and traceability information.

24. Subphase 3.8.20: Collaboration & Advanced UX
    Objective

Make Requirements Studio efficient for individual PMs and teams.

Features
Inline comments.
Mentions.
Reviewer assignments.
Bulk operations.
Saved filters.
Custom table columns.
Keyboard navigation.
Drag-and-drop hierarchy.
Requirement comparison.
Split-screen document references.
AI suggestions.
Review notifications.
Activity timeline.
High-end addition: Requirement Branches

Allow users to explore alternative requirement sets.

Example:

mvp-minimal
mvp-enterprise

Each branch can contain different proposed scope decisions.

Users can compare branches and selectively merge approved changes.

This should build on the existing Product Branching architecture, not introduce another incompatible version system.

Acceptance gate

Users can review and manage requirements efficiently while preserving permissions, history, and data integrity.

25. Subphase 3.8.21: Security, Performance & Reliability
    Objective

Ensure Requirements Studio is production-oriented.

Security
Workspace isolation.
Project authorization.
Requirement-level permissions.
Agent tool authorization.
Approval enforcement.
Input validation.
Audit logging.
Secure exports.
Reliability
Optimistic concurrency.
Transactional updates.
Idempotent operations.
Failed-job recovery.
Event delivery retries.
Relationship integrity.
Safe revision restoration.
Initial performance targets

These are proposed targets for controlled testing.

Operation Target
Requirement lookup p95 < 200 ms
Requirements list, paginated p95 < 500 ms
Requirement update p95 < 500 ms
Dependency traversal, small graph p95 < 500 ms
Quality analysis Under 10 seconds, model-dependent
Duplicate detection, 500 requirements Under 5 seconds after indexing
Impact report, small graph p95 < 1 second
Baseline comparison, 500 requirements Under 3 seconds
Benchmark datasets

Test with:

100 requirements.
500 requirements.
2,000 requirements.
Nested hierarchies.
Dense dependencies.
Multiple approved baselines.
Concurrent editing.
Acceptance gate

Core operations meet agreed performance targets and preserve data integrity under concurrent changes.

26. Subphase 3.8.22: End-to-End Validation
    Objective

Verify the complete Requirements Studio workflow.

Test scenario: Healthcare Appointment Platform

Step 1: Import

Import an approved product brief.

Expected:

Source preserved.
Candidate requirements extracted.
Duplicates identified.

Step 2: Generate

Ask:

"Generate complete MVP requirements for appointment booking."

Expected:

Structured requirements.
Relevant acceptance criteria.
Explicit assumptions.
Evidence references.

Step 3: Organize

Group requirements into features and epics.

Expected:

Valid hierarchy.
Stable requirement IDs.
No invalid cycles.

Step 4: Analyze

Run quality and conflict checks.

Expected:

Ambiguous requirements flagged.
Known conflicts identified.
Missing criteria reported.

Step 5: Link

Connect booking requirements to research and user-flow diagrams.

Expected:

Correct Product Brain relationships.
Navigable references.

Step 6: Prioritize

Define MVP scope.

Expected:

Priority recorded.
Scope dependencies checked.
Trade-offs visible.

Step 7: Approve

Create MVP Baseline v1.0.

Expected:

Approved versions captured.
Reviewer recorded.
Historical baseline immutable.

Step 8: Change

Modify appointment cancellation requirements.

Expected:

New revision.
Field-level diff.
Downstream impact report.

Step 9: Review impact

Inspect affected PRDs, diagrams, and task candidates.

Expected:

Correct affected items.
No unrelated modifications.
Approval required where applicable.

Step 10: Export

Generate engineering handoff.

Expected:

Correct requirements.
Acceptance criteria.
Dependencies.
Traceability.

Step 11: Restore

Restore a historical requirement revision.

Expected:

New revision created.
Previous history preserved.
Relationships revalidated.

Step 12: Security

Attempt unauthorized access.

Expected:

Access denied.
No restricted information exposed. 27. Quality Evaluation

Create a golden test dataset containing:

100 functional requirements.
40 nonfunctional requirements.
30 user stories.
20 intentionally ambiguous requirements.
15 duplicate pairs.
15 contradictory pairs.
20 dependency relationships.
10 requirement change scenarios.

These are proposed test fixtures, not actual product data.

Evaluation metrics
Metric Initial target
Requirement schema validity 100%
Stable identifier preservation 100%
Citation reference validity ≥ 98%
Seeded duplicate detection recall ≥ 90%
Seeded conflict detection recall ≥ 85%
Direct dependency impact recall 100%
Unauthorized modifications 0
Historical revision loss 0
Approved baseline mutation 0

We should measure false positives alongside recall.

A system that flags every requirement as conflicting is not useful.

28. Recommended Execution Order

We'll implement the feature in eight waves.

Wave Subphases Outcome
A: Foundation 3.8.1–3.8.3 Architecture, data model, IDE interface
B: Creation 3.8.4–3.8.8 Capture, AI generation, hierarchy, editor, criteria
C: Intelligence 3.8.9–3.8.12 Quality, conflicts, dependencies, evidence
D: Product Planning 3.8.13–3.8.14 Scope, prioritization, agent operations
E: Governance 3.8.15–3.8.17 Approval, versioning, impact analysis
F: Integration 3.8.18–3.8.19 Cross-studio workflows and exports
G: Polish 3.8.20–3.8.21 Collaboration, security, performance
H: Validation 3.8.22 Final E2E verification
Continuous integration rule

At the end of every wave:

Requirements Studio must remain functional.
Database migrations must succeed.
Existing OneSource features must continue working.
New APIs must have automated tests.
Agent tools must enforce permissions.
Product Brain relationships must remain consistent.
Documentation must be updated. 29. Stage 3.8 Definition of Done
Requirements foundation
Structured requirements model.
Requirement lifecycle.
Stable identifiers.
Requirements Studio UI.
Requirements hierarchy.
Structured editor.
AI capabilities
Requirement extraction.
AI generation.
Acceptance criteria generation.
Quality analysis.
Duplicate detection.
Conflict detection.
Agent operations.
Product intelligence
Product Brain integration.
Evidence traceability.
Dependency management.
Scope management.
Impact analysis.
Living Requirements.
Governance
Review workflows.
Approval controls.
Immutable baselines.
Version history.
Change comparison.
Audit records.
Integration
Document Studio.
Research Studio.
Ideation Studio.
AI Canvas.
AI Chat.
Export and handoff.
Quality
Security tests.
Integration tests.
E2E tests.
Performance benchmarks.
Regression tests.
Documentation. 30. What We'll Defer

Stage 3.8 will not attempt to implement:

Full Roadmap Studio.
Sprint management.
Engineering task boards.
Jira or Linear two-way synchronization.
Automated test execution.
Production deployment management.
Portfolio-level requirements governance.
Enterprise compliance certification.

These belong to later features or platform milestones.

31. Integration With Future Features
    Future feature Requirements Studio contribution
    Roadmap Studio Approved requirements become planning candidates
    Task Management Requirements generate implementation tasks
    Decision Intelligence Requirement changes connect to decision history
    Product Impact Graph Requirement relationships drive impact analysis
    Presentation Studio Requirements feed stakeholder summaries
    Analytics Studio Requirements connect to product outcomes
32. Final Stage 3.8 Summary
    Item Decision
    Feature AI Requirements Management Studio
    Subphases 22
    Canonical storage Product Brain
    AI Existing Ask, Plan, Agent Runtime
    Primary capability Structured, traceable requirements
    Intelligence Quality, conflicts, dependencies
    Governance Reviews, approvals, immutable baselines
    Signature feature Living Requirements
    Integration Research, Ideation, Documents, Canvas
    Next feature Stage 3.9, Intelligent Roadmap Studio
    Immediate Next Task: 3.8.1, Requirements Architecture

We'll begin with:

Existing Product Brain contract audit.
Requirements domain boundaries.
Requirement entity schemas.
Hierarchy and relationship contracts.
Acceptance criteria model.
AI generation and editing tool contracts.
Review and approval integration.
Versioning and baseline rules.
Cross-studio integration contracts.
Architecture tests.
My final recommendation

There are four capabilities we must get right:

Structured requirements: Requirements must be real product entities, not just paragraphs inside documents.
Evidence traceability: Every requirement should have an understandable origin, rationale, or explicitly recorded assumption.
AI-assisted quality: OneSource should identify ambiguity, missing acceptance criteria, duplicates, and potential conflicts.
Change intelligence: When requirements evolve, OneSource must show what else may be affected before applying changes.

Our completion goal: A user can transform research and product concepts into approved, testable requirements, manage their evolution, and safely connect them to planning and execution.

That makes Requirements Studio a core part of the Cursor for Product Managers.

Stage 3.8 is fully planned. Implementation and validation remain pending.

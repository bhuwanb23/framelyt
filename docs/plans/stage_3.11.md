OneSource PM: Stage 3.11, AI Decision Intelligence & Change Management Studio
Complete End-to-End Feature Development Blueprint

Project: OneSource PM
Product: AI-Native Product Development IDE
Stage: 3, Feature-by-Feature Development
Feature: 3.11, Decision Intelligence & Change Management
Previous Feature: 3.10, Task Management & Execution Studio
Next Feature: 3.12, Product Impact Graph
Status: Planned, implementation pending

Bhuwan, this is one of the most important features in the entire OneSource architecture.

We've established the plans for Research, Ideation, Documents, Canvas, Requirements, Roadmaps, and Task Management.

Now we need to connect those systems through something more powerful:

An intelligence system that understands what decisions were made, why they were made, what changed, and how those changes affect the product.

We're not building another decision log.

We're building an AI-native decision and change intelligence engine that becomes the reasoning and governance layer of OneSource.

1. What We're Building

Imagine you're managing a SaaS CRM product.

Three months ago, your team decided:

"Include WhatsApp integration in the MVP."

That decision influenced:

Product requirements.
Authentication and messaging architecture.
Engineering tasks.
Roadmap milestones.
Customer communication.
Success metrics.

Now you tell OneSource:

"Remove WhatsApp integration from the MVP and move it to Phase 2."

OneSource should:

Identify the existing decision.
Retrieve its original reasoning and evidence.
Understand the proposed change.
Identify affected requirements.
Find related documents and diagrams.
Analyze roadmap and task dependencies.
Identify potential conflicts.
Estimate scheduling consequences using available planning data.
Generate a structured change proposal.
Show before-and-after differences.
Explain the trade-offs.
Request the necessary approvals.
Apply only approved modifications.
Preserve the original decision.
Record the new decision and its rationale.
Update relevant Product Brain relationships.
Notify affected stakeholders when configured.
Maintain a complete, navigable change history.
Signature capability: Decision-to-Impact Intelligence

Every significant product decision should have a recorded rationale, supporting evidence, connected artifacts, and an understandable history of consequences.

2. Core Decision Intelligence Experience

The studio will support seven primary workflows.

Workflow Purpose
Capture Record product decisions and alternatives
Understand Explain why decisions were made
Evaluate Compare options and trade-offs
Challenge Identify weak assumptions and contradictions
Change Propose modifications to product decisions
Review Inspect consequences and approve changes
Trace Reconstruct decision history and downstream effects
AI interaction modes

Ask Mode

Why did we choose this approach?
What evidence supported the decision?
Which decisions affect authentication?
What changed since the previous release?

Plan Mode

Compare alternative decisions.
Evaluate trade-offs.
Identify potentially affected artifacts.
Prepare a change proposal.

Agent Mode

Create decision drafts.
Research supporting evidence.
Generate alternatives.
Analyze downstream impacts.
Prepare artifact modifications.
Submit approval requests.
Apply authorized changes through existing platform services.

Non-negotiable: AI cannot independently approve consequential product decisions.

3. Technical Architecture

We'll extend the existing modular monolith.

Component Responsibility
Decision Domain Decisions, alternatives, rationale, status
Decision Intelligence Engine Decision analysis and reasoning
Change Management Engine Change requests and lifecycle
Impact Analysis Engine Downstream consequence detection
Product Brain Canonical entities and relationships
Relationship Engine Dependency traversal
Artifact Engine Artifact revisions
AI Agent Runtime Decision analysis and change proposals
Workflow Engine Human review and approval
Event System Durable change propagation
Document Studio Decision records and reports
Roadmap Studio Scheduling and planning impacts
Task Management Execution consequences
IDE Workspace Decision Intelligence interface
Architectural decision

A decision must be a first-class, versioned Product Brain entity.

A change request is a separate object.

An approved decision describes what was chosen.

A change request describes what someone proposes to modify.

An impact report describes what may be affected.

These must not be mixed into one unstructured AI-generated document.

4. Complete Stage 3.11 Roadmap

We'll divide this feature into 24 subphases.

Subphase Name Primary deliverable
3.11.1 Decision Intelligence Architecture Domain boundaries and contracts
3.11.2 Decision Domain & Data Model Structured decision entities
3.11.3 Decision Intelligence Studio UI Native IDE experience
3.11.4 Decision Capture & Extraction Multi-source decision capture
3.11.5 Decision Log & Repository Searchable decision history
3.11.6 AI Decision Analysis Context-aware reasoning
3.11.7 Alternatives & Trade-off Engine Structured option comparison
3.11.8 Evidence & Rationale Intelligence Decision provenance
3.11.9 AI Decision Challenge Engine Critical evaluation
3.11.10 Decision Relationship Intelligence Cross-product decision links
3.11.11 Decision Lifecycle & Governance Controlled decision states
3.11.12 Change Request Management Structured change proposals
3.11.13 Change Detection & Classification Material change identification
3.11.14 Cross-Studio Impact Analysis Affected artifact discovery
3.11.15 Change Simulation & Alternatives Compare possible outcomes
3.11.16 AI Change Proposal Generation Reviewable modification plans
3.11.17 Human Approval & Change Application Safe execution
3.11.18 Decision Versioning & Product Time Travel Historical reconstruction
3.11.19 Conflict, Drift & Staleness Intelligence Consistency monitoring
3.11.20 AI Agent Decision Operations Controlled agent workflows
3.11.21 Notifications, Reports & Collaboration Team decision coordination
3.11.22 Cross-Studio Integration & APIs Platform-wide decision intelligence
3.11.23 Security, Performance & Reliability Production hardening
3.11.24 End-to-End Validation Complete feature verification 5. Subphase 3.11.1: Decision Intelligence Architecture
Objective

Establish the complete decision and change-management architecture.

Implementation units

3.11.1.1: Audit existing platform

Review:

Stage 2 Product Brain.
Relationship Engine.
Change and Diff Engine.
Workflow and Approval Engine.
Event System.
Agent Runtime.
Artifact Versioning.
Stage 3.8 Requirements.
Stage 3.9 Roadmaps.
Stage 3.10 Tasks.

3.11.1.2: Define domain ownership

The Decision Domain owns:

Decision records.
Alternatives.
Decision rationale.
Decision lifecycle.
Decision reviews.

The Change Domain owns:

Change requests.
Proposed modifications.
Change classifications.
Impact assessments.
Change application records.

Existing platform services continue to own their respective canonical entities.

3.11.1.3: Define service contracts

interface DecisionService {
createDraft(input: CreateDecisionInput): Promise<Decision>;

get(id: string): Promise<Decision>;

analyze(id: string): Promise<DecisionAnalysis>;

compareAlternatives(
id: string
): Promise<AlternativeComparison>;

getEvidence(id: string): Promise<DecisionEvidence[]>;

getHistory(id: string): Promise<DecisionRevision[]>;

proposeChange(
id: string,
input: DecisionChangeInput
): Promise<ChangeRequest>;
}

Production operations must enforce authenticated actor context, project authorization, and expected entity versions.

3.11.1.4: Define domain events

decision.created
decision.submitted
decision.approved
decision.rejected
decision.superseded
decision.review.requested

change.requested
change.analyzed
change.approved
change.rejected
change.applied
change.failed

3.11.1.5: Define integration contracts

All change operations must use existing domain services, not direct AI-generated database writes.

Acceptance gate

Decision Intelligence integrates with existing platform services without duplicating authorization, versioning, or approval infrastructure.

6. Subphase 3.11.2: Decision Domain & Data Model
   Objective

Create structured, persistent decision records.

Core entities
Entity Purpose
Decision Recorded product choice
DecisionAlternative Option considered
DecisionRationale Reasoning behind the choice
DecisionEvidence Supporting or opposing evidence
DecisionReview Review and approval record
DecisionRevision Historical version
DecisionRelationship Connection to product entities
ChangeRequest Proposed product change
ChangeOperation Individual proposed modification
ImpactAssessment Potential downstream consequences
ChangeApplication Actual applied changes
Decision schema
interface ProductDecision {
id: string;
key: string;

workspaceId: string;
projectId: string;

title: string;
description: string;

status: DecisionStatus;

selectedAlternativeId?: string;

rationale: string;
assumptions: string[];

ownerId?: string;
approvedBy?: string;

version: number;

createdAt: string;
updatedAt: string;
}

Stable identifiers
DEC-001
DEC-002
DEC-003

Internal UUIDs remain primary identifiers.

Decision categories
Product strategy.
Feature scope.
User experience.
Technical architecture.
Pricing.
Prioritization.
Release planning.
Customer segment.
Business model.
Operational policy.
Acceptance gate

Decisions can be created, revised, linked, retrieved, and historically reconstructed.

7. Subphase 3.11.3: Decision Intelligence Studio UI
   Objective

Create a dedicated decision-management experience inside OneSource.

Main layout

Left: Decision Explorer

Active decisions.
Pending decisions.
Superseded decisions.
Change requests.
Review queue.
Decision history.

Center: Decision Workbench

Decision details.
Alternatives.
Evidence.
Trade-offs.
Impact analysis.
Change comparison.
Timeline.

Right: AI Decision Assistant

Explain decision.
Challenge assumptions.
Compare alternatives.
Analyze impact.
Generate change proposal.
Main views
Decision List.
Decision Detail.
Alternatives Comparison.
Evidence Explorer.
Change Requests.
Impact Review.
Decision Timeline.
Historical Comparison.
Acceptance gate

Users can navigate, inspect, create, and review decisions without leaving the IDE.

8. Subphase 3.11.4: Decision Capture & Extraction
   Objective

Capture decisions from different product workflows.

Supported sources
Meeting notes.
AI conversations.
PRDs.
Research reports.
Requirements reviews.
Roadmap planning.
Sprint reviews.
Canvas discussions.
Manual input.
Capture pipeline
Select source.
Extract candidate decision.
Identify selected alternative.
Extract recorded rationale.
Identify supporting evidence.
Identify related entities.
Detect existing decisions.
Present review.
Confirm decision draft.
Preserve provenance.
Critical distinction

AI must distinguish:

Explicit decisions.
Proposed decisions.
Recommendations.
Assumptions.
Unresolved discussions.

A recommendation in meeting notes must not automatically become an approved decision.

Acceptance gate

Decision extraction preserves original context and does not incorrectly mark proposals as approved choices.

9. Subphase 3.11.5: Decision Log & Repository
   Objective

Build a reliable, searchable decision history.

Features
Decision register.
Search.
Filters.
Categories.
Status tracking.
Ownership.
Related artifacts.
Evidence references.
Decision chronology.
Review dates.
Supersession links.
Example
Decision Status Related feature
DEC-001: Email authentication Approved Authentication
DEC-002: Social login Superseded Authentication
DEC-003: WhatsApp integration Under review Messaging
Acceptance gate

Users can find current and historical decisions and understand which decisions remain authoritative.

10. Subphase 3.11.6: AI Decision Analysis
    Objective

Help users understand product decisions.

Capabilities
Explain recorded rationale.
Summarize supporting evidence.
Identify assumptions.
Compare historical decisions.
Find affected product entities.
Identify unresolved questions.
Explain strategic alignment.
Example

User asks:

"Why did we postpone WhatsApp integration?"

OneSource retrieves:

The relevant decision.
Recorded rationale.
Supporting research.
Related roadmap changes.
Historical context.

If the rationale was never recorded, OneSource must explicitly say so.

Acceptance gate

AI explanations accurately reflect recorded decision history and cite relevant evidence.

11. Subphase 3.11.7: Alternatives & Trade-off Engine
    Objective

Support deliberate comparison before committing to a decision.

Comparison dimensions
Customer value.
Strategic alignment.
Implementation effort.
Delivery risk.
Cost.
Dependencies.
Evidence strength.
Operational complexity.
Reversibility.
Features
Alternative creation.
Comparison tables.
Weighted criteria.
Trade-off analysis.
Sensitivity analysis.
Scenario assumptions.
Recommendation drafts.
Decision rationale generation.
Important rule

AI-generated scores are not objective truth.

The system must distinguish measured inputs, user estimates, and AI assumptions.

Acceptance gate

Given identical inputs, deterministic comparison calculations produce reproducible results.

12. Subphase 3.11.8: Evidence & Rationale Intelligence
    Objective

Preserve why a decision was made.

Evidence model

Support:

Supporting evidence.
Opposing evidence.
Research references.
Customer feedback.
Technical findings.
Product metrics.
Explicit assumptions.
Rationale structure

Each decision should answer:

What was decided?
What problem was being solved?
Which alternatives were considered?
Why was this alternative selected?
What evidence supported it?
What uncertainty remained?
What conditions should trigger reconsideration?
Acceptance gate

Users can trace a decision to its recorded rationale and supporting or opposing evidence.

13. Subphase 3.11.9: AI Decision Challenge Engine
    Objective

Critically evaluate product decisions.

Challenge dimensions
Unsupported assumptions.
Weak evidence.
Conflicting research.
Unconsidered alternatives.
Technical feasibility.
Strategic inconsistency.
Opportunity cost.
Reversibility.
Downstream consequences.
Example

Decision:

"Build a custom authentication system."

The critic may identify:

Security responsibilities.
Maintenance burden.
Existing alternatives.
Unverified implementation-cost assumptions.
Critique modes
Constructive review.
Adversarial review.
Technical review.
Customer-value review.
Business-risk review.
Acceptance gate

The critic identifies seeded weaknesses and provides actionable, evidence-aware challenges.

14. Subphase 3.11.10: Decision Relationship Intelligence
    Objective

Connect decisions to the product knowledge graph.

Relationship examples
DECISION SUPPORTS REQUIREMENT
DECISION EXCLUDES FEATURE
DECISION AFFECTS ROADMAP
DECISION SUPERSEDES DECISION
DECISION REFERENCES RESEARCH
DECISION CONSTRAINS DESIGN

Features
Relationship creation.
Relationship validation.
Incoming and outgoing links.
Decision dependency queries.
Related-decision discovery.
Supersession traversal.
Missing-link detection.
Acceptance gate

OneSource can trace an approved decision to its connected requirements, artifacts, and execution work.

15. Subphase 3.11.11: Decision Lifecycle & Governance
    Objective

Control how decisions become authoritative.

Decision states
DRAFT
PROPOSED
IN_REVIEW
APPROVED
REJECTED
SUPERSEDED
ARCHIVED

Features
Submit for review.
Assign reviewer.
Approve.
Reject.
Request changes.
Record rationale.
Record approval.
Define review conditions.
Supersede decisions.
Maintain decision history.
Important rule

An approved decision cannot be silently rewritten.

Material changes create new revisions or superseding decisions.

Acceptance gate

Decision transitions respect authorization, preserve history, and prevent unauthorized approvals.

16. Subphase 3.11.12: Change Request Management
    Objective

Create structured proposals for product changes.

Change request fields
Change request ID.
Title.
Description.
Reason.
Initiating decision.
Target entities.
Proposed operations.
Expected base versions.
Impact assessment.
Requester.
Reviewer.
Status.
Lifecycle
DRAFT
SUBMITTED
ANALYZING
READY_FOR_REVIEW
APPROVED
REJECTED
APPLYING
APPLIED
FAILED
CANCELLED

Example

CHG-014: Remove WhatsApp integration from MVP

The request identifies the intended scope change without immediately modifying the product.

Acceptance gate

Change requests can be created, reviewed, revised, and tracked independently from the actual product modifications.

17. Subphase 3.11.13: Change Detection & Classification
    Objective

Identify meaningful changes across product artifacts.

Change categories
Scope change.
Requirement change.
Priority change.
Schedule change.
Resource change.
Technical decision change.
Product strategy change.
Evidence change.
Dependency change.
Detection methods
Structured field differences.
Entity version comparison.
Relationship changes.
Semantic change analysis.
Event-driven change detection.
Materiality classification

Cosmetic: Formatting or wording without intended meaning change.

Minor: Localized change with limited consequences.

Material: Change affecting approved scope, behavior, dependencies, or commitments.

Critical: Change potentially affecting major commitments, security, compliance, or release feasibility.

AI classifications remain reviewable suggestions.

Acceptance gate

The system distinguishes seeded cosmetic changes from meaningful product changes with acceptable false-positive rates.

18. Subphase 3.11.14: Cross-Studio Impact Analysis
    Objective

Identify the consequences of proposed changes.

This is the core intelligence engine of Stage 3.11.

Impact sources
Requirements.
Roadmaps.
Tasks.
Documents.
Canvas diagrams.
Research findings.
Product goals.
Decisions.
Milestones.
Metrics.
Impact pipeline
Read proposed change.
Identify changed entities.
Retrieve their current versions.
Traverse direct relationships.
Expand relevant downstream dependencies.
Analyze semantic references.
Classify potential impacts.
Identify conflicts.
Estimate planning consequences where inputs exist.
Produce a structured impact report.
Impact levels
Level Meaning
Direct Explicit relationship to changed entity
Indirect Connected through dependency chain
Potential AI-inferred relationship requiring review
Confirmed Validated affected relationship
Unresolved Insufficient information
Important distinction

Relationship traversal identifies candidates for impact. It does not prove every connected artifact requires modification.

Acceptance gate

Directly linked affected artifacts are identified correctly, and inferred impacts are clearly distinguished from confirmed relationships.

19. Subphase 3.11.15: Change Simulation & Alternatives
    Objective

Allow users to evaluate changes before applying them.

Supported scenarios
Remove feature.
Delay release.
Reduce scope.
Change priority.
Replace technology.
Change team capacity.
Modify product strategy.
Reverse a decision.
Example

User:

"What happens if we postpone WhatsApp integration by six weeks?"

OneSource:

Creates an isolated scenario.
Applies hypothetical changes.
Recalculates relevant roadmap dependencies.
Identifies affected tasks.
Generates a comparison.
Explains assumptions.
Simulation outputs
Affected requirements.
Changed roadmap items.
Potential schedule effects.
Task consequences.
Risk changes.
Assumptions.
Unknowns.
Acceptance gate

Scenario analysis never modifies the approved product state.

20. Subphase 3.11.16: AI Change Proposal Generation
    Objective

Turn impact analysis into actionable proposed modifications.

Proposal contents

Each proposed operation should contain:

Target entity.
Current version.
Proposed change.
Reason.
Supporting decision.
Expected impact.
Required approval.
Validation checks.
Example

For removing WhatsApp integration:

Target Proposed action
MVP requirement Move out of current scope
Roadmap item Move to later phase
Engineering task Request cancellation or deferral
PRD Update MVP scope section
Canvas Review messaging flow
Decision log Create superseding decision
AI operation rules
Use structured operations.
Validate target IDs.
Preserve unrelated fields.
Respect expected versions.
Never apply unreviewed protected changes.
Acceptance gate

The agent generates a coherent, schema-valid change proposal with traceable target entities.

21. Subphase 3.11.17: Human Approval & Change Application
    Objective

Apply approved product changes safely.

Approval workflow
Submit change request.
Generate impact report.
Display proposed operations.
Review affected artifacts.
Approve or reject operations.
Revalidate current versions.
Apply authorized changes.
Record revisions.
Emit domain events.
Verify final state.
Critical engineering decision

A change spanning several domain services may not fit into one database transaction.

Use a durable change-application workflow with:

Idempotent operations.
Ordered execution.
Checkpoints.
Failure recovery.
Compensating actions where safe.
Explicit partial-failure states.

Never claim an entire change succeeded when only some operations completed.

Acceptance gate

Approved changes are applied exactly once in effect, and partial failures are visible and recoverable.

22. Subphase 3.11.18: Decision Versioning & Product Time Travel
    Objective

Allow users to reconstruct historical product decisions and states.

Features
Immutable decision revisions.
Historical snapshots.
Decision timeline.
Before-and-after comparison.
Supersession history.
Historical artifact references.
Product state reconstruction.
Restore proposal generation.
Example

User asks:

"What did our MVP scope look like before we removed WhatsApp integration?"

OneSource reconstructs the historical scope using recorded entity versions and relevant decision history.

Important distinction

Product Time Travel must reconstruct recorded history.

It must not ask AI to invent what the product probably looked like.

Acceptance gate

Historical views reproduce known recorded states accurately and identify gaps where historical data is unavailable.

23. Subphase 3.11.19: Conflict, Drift & Staleness Intelligence
    Objective

Detect inconsistencies between approved product decisions and existing artifacts.

Examples
PRD references a removed feature.
Roadmap includes an excluded requirement.
Task remains active after its requirement was superseded.
Diagram references an outdated workflow.
Two approved decisions contradict each other.
Stakeholder report references an older roadmap baseline.
Features
Decision conflict detection.
Stale reference detection.
Artifact drift analysis.
Contradiction review.
Missing-update detection.
Review queue.
Resolution tracking.
Detection strategy

Combine deterministic reference/version checks with AI-assisted semantic analysis.

Acceptance gate

Known stale references are detected without automatically rewriting approved artifacts.

24. Subphase 3.11.20: AI Agent Decision Operations
    Objective

Expose decision intelligence through the existing Agent Runtime.

Agent tools
decision.search
decision.read
decision.create_draft
decision.get_history
decision.get_evidence
decision.compare_alternatives
decision.challenge
decision.propose_change

change.create_request
change.analyze_impact
change.simulate
change.generate_operations
change.submit_review
change.get_status

Example

User:

"Review our authentication strategy and recommend whether social login should remain in the MVP."

Agent:

Retrieves current decisions.
Reads supporting research.
Identifies related requirements.
Compares alternatives.
Evaluates constraints.
Produces a recommendation.
Creates a draft decision proposal.

The agent does not approve the recommendation.

Acceptance gate

Agents can analyze decisions and propose changes without bypassing governance.

25. Subphase 3.11.21: Notifications, Reports & Collaboration
    Objective

Keep affected team members informed.

Features
Decision comments.
Mentions.
Review assignments.
Approval notifications.
Change-impact notifications.
Decision summaries.
Change reports.
Weekly decision digest.
Pending-review dashboard.
Stakeholder summaries.
Generated reports
Decision record.
Alternatives comparison.
Change impact report.
Decision history report.
Scope change summary.
Roadmap impact summary.
Product change digest.
Human-control rule

External communication requires authorization.

Acceptance gate

Notifications and reports reflect actual decision and change states without inventing approvals or completed actions.

26. Subphase 3.11.22: Cross-Studio Integration & APIs
    Objective

Make Decision Intelligence available throughout OneSource.

Studio Integration
Research Studio Evidence supporting decisions
Ideation Studio Concept selection and rejection rationale
Requirements Studio Requirement approvals and scope changes
Roadmap Studio Prioritization and schedule decisions
Task Management Execution impacts
Document Studio Decision records and stale-content review
AI Canvas Decision trees and affected visual elements
Product Brain Decision memory and relationships
AI Chat Decision explanation and change execution
APIs
POST /api/v1/projects/:id/decisions
GET /api/v1/projects/:id/decisions
GET /api/v1/decisions/:id
PATCH /api/v1/decisions/:id

GET /api/v1/decisions/:id/history
GET /api/v1/decisions/:id/evidence
POST /api/v1/decisions/:id/review

POST /api/v1/projects/:id/changes
GET /api/v1/changes/:id
POST /api/v1/changes/:id/analyze
POST /api/v1/changes/:id/simulate
POST /api/v1/changes/:id/submit
POST /api/v1/changes/:id/approve
POST /api/v1/changes/:id/apply

All operations require resource-level authorization.

Acceptance gate

Every supported studio can reference decision records and submit relevant change proposals through shared contracts.

27. Subphase 3.11.23: Security, Performance & Reliability
    Objective

Make Decision Intelligence dependable for consequential product changes.

Security controls
Workspace isolation.
Project authorization.
Decision-level permissions.
Approval authorization.
Agent tool restrictions.
Audit logging.
Secure evidence access.
Prompt injection defenses.
Change-operation validation.
Reliability controls
Optimistic concurrency.
Immutable history.
Transactional outbox.
Idempotent operations.
Durable change workflows.
Failure recovery.
Event deduplication.
Stale-approval rejection.
Proposed performance targets

These are initial targets for controlled testing.

Operation Target
Decision lookup p95 < 200 ms
Decision search p95 < 500 ms
Decision history retrieval p95 < 500 ms
Direct impact traversal p95 < 500 ms
Small-graph impact analysis p95 < 1 second
Structured diff generation p95 < 1 second
Change request creation p95 < 500 ms
Approval processing p95 < 500 ms, excluding application
Historical state retrieval p95 < 2 seconds
Benchmark datasets

Test with:

100 decisions.
500 decisions.
2,000 decisions.
10,000 relationships.
Multiple decision revisions.
Cross-studio dependencies.
Concurrent change requests.
Partial application failures.
Acceptance gate

Critical decision operations preserve authorization, history, and consistency under concurrent changes.

28. Subphase 3.11.24: End-to-End Integration & Validation
    Objective

Verify the complete Decision Intelligence workflow.

Test scenario: CRM WhatsApp Integration Decision

Step 1: Capture

Create:

DEC-014: Include WhatsApp integration in MVP

Expected:

Decision draft created.
Alternatives recorded.
Evidence linked.

Step 2: Approve

Approve the decision.

Expected:

Reviewer recorded.
Immutable approved revision.
Product Brain updated.

Step 3: Connect

Link the decision to:

Messaging requirement.
Roadmap milestone.
Engineering tasks.
PRD.
Messaging-flow diagram.

Expected:

Valid relationships.
Navigable references.

Step 4: Ask

Ask:

"Why did we include WhatsApp integration?"

Expected:

Recorded rationale.
Supporting evidence.
No invented reasoning.

Step 5: Challenge

Ask AI to critique the decision.

Expected:

Risks identified.
Alternatives considered.
Evidence gaps highlighted.

Step 6: Propose change

Ask:

"Move WhatsApp integration from MVP to Phase 2."

Expected:

Change request created.
Original decision preserved.

Step 7: Analyze impact

Expected:

Related requirements identified.
Roadmap effects identified.
Active tasks identified.
PRD and diagram references flagged.

Step 8: Simulate

Compare:

Keep in MVP.
Move to Phase 2.
Remove entirely.

Expected:

Separate scenarios.
Explicit assumptions.
No canonical changes.

Step 9: Generate proposal

Expected:

Structured operations.
Before-and-after differences.
Approval requirements.

Step 10: Approve

An authorized reviewer approves selected operations.

Expected:

Permissions checked.
Base versions revalidated.
Approval recorded.

Step 11: Apply

Expected:

Approved operations executed.
New revisions created.
Events emitted.
Partial failures handled.

Step 12: Verify

Expected:

Current requirements reflect approved scope.
Roadmap updated where approved.
Tasks updated where approved.
Documents and diagrams flagged or updated according to approval.

Step 13: Time Travel

Ask:

"What was our MVP scope before this decision changed?"

Expected:

Historical state reconstructed.
Original decision available.
Change history navigable.

Step 14: Security

Attempt an unauthorized approval.

Expected:

Access denied.
No protected modifications. 29. Quality Evaluation

Create a controlled evaluation dataset containing:

100 decision records.
50 alternatives.
100 evidence relationships.
50 change requests.
100 direct artifact relationships.
50 indirect dependencies.
20 contradictory decisions.
20 stale-reference cases.
20 concurrent-change scenarios.
10 partial-failure scenarios.

These are proposed synthetic fixtures.

Evaluation metrics
Metric Initial target
Decision schema validity 100%
Decision history preservation 100%
Direct impact recall 100%
Structured diff correctness 100% on deterministic fixtures
Invalid approval acceptance 0
Unapproved protected modifications 0
Duplicate change effects 0
Historical reconstruction correctness 100% on known fixtures
Partial failure visibility 100%
Fabricated decision citations 0 in golden tests

For semantic impact detection, also measure precision and recall. Avoid claiming perfect detection of indirect or inferred consequences.

30. Recommended Execution Order

We'll implement the feature in eight waves.

Wave Subphases Outcome
A: Foundation 3.11.1–3.11.5 Architecture, entities, UI, capture, repository
B: Decision Intelligence 3.11.6–3.11.10 Analysis, alternatives, evidence, critique, relationships
C: Governance 3.11.11–3.11.13 Decision lifecycle, change requests, classification
D: Impact Intelligence 3.11.14–3.11.16 Impact analysis, simulation, proposals
E: Controlled Execution 3.11.17–3.11.18 Approval, application, time travel
F: Consistency & Agents 3.11.19–3.11.20 Drift detection and AI operations
G: Integration 3.11.21–3.11.23 Collaboration, APIs, security, reliability
H: Validation 3.11.24 Complete E2E verification
Continuous integration rule

At the end of every wave:

Existing OneSource features remain functional.
New domain APIs have automated tests.
Database migrations succeed.
Product Brain relationships remain consistent.
Agent tools enforce permissions.
Approved decisions remain protected.
Change operations preserve audit history.
Documentation reflects implemented behavior. 31. Stage 3.11 Definition of Done
Decision foundation
Structured decision model.
Decision capture.
Decision repository.
Decision lifecycle.
Alternatives and rationale.
Evidence linking.
AI intelligence
Decision explanation.
Decision critique.
Alternative comparison.
Decision relationship analysis.
Change classification.
Impact analysis.
Change simulation.
Change management
Change requests.
Structured change proposals.
Before-and-after diffs.
Human approvals.
Safe change application.
Partial-failure recovery.
Immutable audit history.
Product intelligence
Product Brain integration.
Requirements integration.
Roadmap integration.
Task integration.
Document and Canvas integration.
Drift detection.
Product Time Travel.
Quality
Security tests passing.
Integration tests passing.
E2E tests passing.
Performance benchmarks recorded.
Regression tests passing.
Documentation updated. 32. What We'll Defer

Stage 3.11 will not implement:

Full visual Product Impact Graph explorer.
Enterprise change advisory boards.
Regulatory compliance certification.
Automated external stakeholder notifications.
Unrestricted autonomous decision-making.
Portfolio-wide governance.
Complex organizational policy engines.
Automatic production deployments.

These belong to later features or enterprise capabilities.

33. Integration With Future Features
    Future feature Decision Intelligence contribution
    Product Impact Graph Visualizes affected entities and relationships
    Presentation Studio Generates decision and change summaries
    Product Analytics Connects decisions to observed outcomes
    Collaboration Expands review and governance workflows
    External Integrations Detects changes originating outside OneSource
    Product Branches Supports alternative product directions and selective adoption
34. Final Stage 3.11 Summary
    Item Decision
    Feature AI Decision Intelligence & Change Management
    Subphases 24
    Canonical storage Product Brain + structured decision entities
    AI Existing Ask, Plan, Agent Runtime
    Primary capability Decision reasoning and controlled change
    Intelligence Evidence, alternatives, conflicts, impact
    Signature capability Decision-to-Impact Intelligence
    Governance Human approvals and immutable history
    Advanced capability Product Time Travel
    Integration Requirements, Roadmaps, Tasks, Documents, Canvas
    Next feature Stage 3.12, Product Impact Graph
    Immediate Next Task: 3.11.1, Decision Intelligence Architecture

We'll begin with:

Audit existing decision and change infrastructure.
Define Decision Domain boundaries.
Define decision and alternative schemas.
Establish evidence and rationale contracts.
Define change request lifecycle.
Define impact assessment interfaces.
Define simulation boundaries.
Define AI decision tools.
Integrate approval and event contracts.
Establish versioning and historical reconstruction rules.
Implement architecture and authorization tests.
My final recommendation

Five capabilities deserve particular attention:

Decision provenance: Preserve what was decided, by whom, why, and using which evidence.
Reliable impact analysis: Distinguish confirmed relationships from AI-inferred consequences.
Safe change execution: Review, approve, and validate modifications before applying them.
Product Time Travel: Reconstruct historical product states from actual records.
Cross-studio consistency: Detect when decisions, requirements, roadmaps, tasks, documents, and diagrams become misaligned.

Our completion goal: A user can understand any recorded product decision, challenge its reasoning, evaluate alternatives, preview the consequences of changing it, safely apply approved modifications, and reconstruct the product's decision history.

This is one of the features that can make OneSource genuinely different from conventional product-management tools.

Stage 3.11 is fully planned. Implementation and validation remain pending.

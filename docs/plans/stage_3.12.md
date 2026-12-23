OneSource PM: Stage 3.12, AI Product Impact Graph
Complete End-to-End Feature Development Blueprint

Project: OneSource PM
Product: AI-Native Product Development IDE
Stage: 3, Feature-by-Feature Development
Feature: 3.12, Product Impact Graph
Previous Feature: 3.11, Decision Intelligence & Change Management
Next Feature: 3.13, AI Presentation Studio
Status: Planned, implementation pending

Bhuwan, this is one of the defining features of OneSource.

We've already designed the Product Brain, Requirements Studio, Roadmap Studio, Task Management, and Decision Intelligence. Now we're going to bring their relationships together into a powerful visual experience.

The Product Impact Graph will let users and AI agents explore how everything in a product connects, understand the consequences of changes, and safely coordinate updates across the entire workspace.

This is not simply another diagram editor.

It is an interactive, evidence-aware representation of the product's actual knowledge and dependencies.

1. What We're Building

Imagine managing a SaaS CRM product.

You tell OneSource:

"Show me everything affected if we remove WhatsApp integration from the MVP."

OneSource should:

Find the canonical WhatsApp requirement.
Retrieve related product decisions.
Identify directly linked tasks.
Identify roadmap dependencies.
Find PRDs and diagrams referencing the requirement.
Identify relevant success metrics.
Traverse downstream relationships.
Distinguish confirmed links from inferred impacts.
Generate an interactive impact graph.
Highlight potentially affected entities.
Explain why each entity appears.
Allow users to inspect individual nodes.
Generate a structured impact report.
Propose relevant changes.
Preview the proposed modifications.
Request approval.
Apply approved changes through existing services.
Update the graph to reflect the new product state.
Signature experience

Select any product entity → Explore its relationships → Simulate a change → Understand the impact → Review proposed updates → Apply safely.

This is the feature that makes the connected architecture visible and useful.

2. What Makes This Different From AI Canvas?

We must keep these features distinct.

AI Canvas, Stage 3.6 Product Impact Graph, Stage 3.12
User-created visual workspace System-generated product relationship view
Supports freeform drawings Represents canonical product entities
Users manually create connections Relationships come from Product Brain
Used for brainstorming and design Used for traceability and impact analysis
Can contain hypothetical ideas Distinguishes recorded facts from inferred relationships
Flexible visual structure Governed by graph and dependency rules

Architectural rule: The Product Impact Graph is a view of the Product Brain, not a separate graph database containing copied product information.

We can reuse React Flow components from Canvas Studio, but the graph must have its own domain-specific interactions.

3. Core Product Experience

The Impact Graph should support six working modes.

Mode Purpose
Explore Navigate product relationships
Trace Follow evidence and implementation lineage
Analyze Identify dependencies and potential consequences
Simulate Explore hypothetical changes
Review Inspect proposed updates and affected entities
Compare Compare graph states across versions or scenarios
AI interactions

Ask Mode

Why is this task connected to this requirement?
Which decisions support this feature?
What depends on this milestone?
Which requirements lack evidence?

Plan Mode

Propose an impact investigation.
Identify relevant relationship paths.
Prepare alternative change scenarios.

Agent Mode

Analyze a change.
Generate an impact report.
Propose missing relationships.
Create change proposals.
Submit changes for approval.

AI must not silently create authoritative relationships or modify approved product state.

4. Technical Architecture

We'll extend the existing modular monolith.

Component Responsibility
Product Brain Canonical entities and relationships
Relationship Engine Graph queries and traversal
Decision Intelligence Change requests and impact classification
Change Engine Diffs and affected-entity analysis
Graph Query Service Filtered graph retrieval
Graph Projection Engine Converts domain relationships into visual nodes
Graph Layout Engine Automatic positioning
Graph Analysis Engine Paths, dependencies, coverage
Scenario Engine Hypothetical graph states
Agent Runtime AI-assisted graph operations
Workflow Engine Reviews and approvals
Event System Graph freshness
IDE Workspace Interactive graph interface
Recommended technology
Frontend: React + TypeScript.
Graph renderer: React Flow.
Graph layout: ELK.js.
Backend: NestJS.
Database: Existing PostgreSQL.
ORM: Prisma.
Graph queries: SQL recursive CTEs and indexed relationship queries.
AI: Existing Agent Runtime.
Background jobs: BullMQ for expensive graph analysis.
Caching: Redis where beneficial.
Critical design decision

Do not introduce Neo4j or another graph database in Stage 3.12 unless measured graph workloads justify it.

PostgreSQL should remain authoritative.

A dedicated graph database can be evaluated later if traversal complexity, scale, or query latency becomes a demonstrated bottleneck.

5. Complete Stage 3.12 Roadmap

We'll divide the feature into 24 subphases.

Subphase Name Primary deliverable
3.12.1 Impact Graph Architecture Domain and graph contracts
3.12.2 Graph Projection Data Model Visual graph representation
3.12.3 Graph Query & Retrieval Engine Authorized graph queries
3.12.4 Graph Explorer UI Native IDE graph interface
3.12.5 Node & Edge Visualization Product-aware visual components
3.12.6 Graph Navigation & Interaction Exploration controls
3.12.7 Graph Filtering & Search Focused relationship exploration
3.12.8 Relationship Traceability Evidence and implementation paths
3.12.9 Dependency Analysis Engine Dependency intelligence
3.12.10 Impact Analysis Visualization Change consequences
3.12.11 AI Graph Assistant Context-aware graph questions
3.12.12 AI Relationship Suggestions Missing-link discovery
3.12.13 Graph Scenario Simulation Hypothetical graph changes
3.12.14 Graph State Comparison Before-and-after visualization
3.12.15 Change Proposal Integration Graph-to-change workflows
3.12.16 Approval & Change Application Safe cross-studio updates
3.12.17 Graph History & Time Travel Historical graph reconstruction
3.12.18 Graph Freshness & Synchronization Event-driven updates
3.12.19 Graph Analytics & Quality Coverage and relationship insights
3.12.20 Cross-Studio Navigation Product-wide graph integration
3.12.21 Graph Export & Sharing Portable impact views
3.12.22 Advanced Graph UX High-end interaction polish
3.12.23 Security, Performance & Reliability Production hardening
3.12.24 End-to-End Validation Complete feature verification 6. Subphase 3.12.1: Impact Graph Architecture
Objective

Define the graph experience without duplicating Product Brain relationships.

Implementation units

3.12.1.1: Audit existing services

Review:

Product Brain entity contracts.
Relationship Engine.
Decision Intelligence.
Change Engine.
Artifact Engine.
Event System.
Agent Runtime.
IDE Editor Registry.

3.12.1.2: Define graph boundaries

The Impact Graph owns:

Graph projections.
Visualization settings.
Graph filters.
Saved graph views.
Impact highlighting.
Graph navigation state.

The Product Brain owns:

Canonical entities.
Canonical relationships.
Entity versions.
Source provenance.

3.12.1.3: Define service contracts

interface ImpactGraphService {
getNeighborhood(
request: NeighborhoodRequest
): Promise<GraphProjection>;

findPaths(
request: PathQuery
): Promise<GraphPath[]>;

analyzeImpact(
request: ImpactRequest
): Promise<ImpactGraphResult>;

compareStates(
request: GraphComparisonRequest
): Promise<GraphDiff>;

getHistoricalGraph(
request: HistoricalGraphRequest
): Promise<GraphProjection>;
}

Production requests must include authenticated actor context and authorization scope.

3.12.1.4: Define graph events

graph.view.created
graph.view.updated
graph.analysis.started
graph.analysis.completed
graph.analysis.failed
graph.projection.invalidated

Canonical entity and relationship changes continue using existing domain events.

Acceptance gate

The graph architecture uses the existing Product Brain as its authoritative source and exposes consistent, permission-aware query contracts.

7. Subphase 3.12.2: Graph Projection Data Model
   Objective

Create a visual representation of product relationships.

Core projection entities
Entity Purpose
GraphNode Visual representation of a product entity
GraphEdge Visual representation of a relationship
GraphProjection Result of a graph query
GraphView Saved filters and layout
GraphScenario Hypothetical graph state
GraphDiff Differences between states
GraphHighlight Impact or selection indicator
Node contract
interface GraphNode {
id: string;
entityId: string;
entityType: string;

label: string;
status: string;

version: number;

position?: {
x: number;
y: number;
};

metadata: Record<string, unknown>;
}

Edge contract
interface GraphEdge {
id: string;

sourceNodeId: string;
targetNodeId: string;

relationshipType: string;

provenance: "RECORDED" | "INFERRED";

verificationStatus: string;
}

Important rule

A graph node represents an existing product entity.

An inferred relationship must be visually distinguished from an authoritative relationship.

Acceptance gate

Graph projections preserve stable entity references and never create duplicate canonical product records.

8. Subphase 3.12.3: Graph Query & Retrieval Engine
   Objective

Retrieve relevant graph neighborhoods efficiently.

Query types
Direct neighbors.
Incoming relationships.
Outgoing relationships.
Multi-hop traversal.
Dependency chains.
Evidence paths.
Shortest paths.
Historical relationships.
Filtered subgraphs.
Query controls
Project scope.
Entity types.
Relationship types.
Maximum depth.
Maximum nodes.
Maximum edges.
Historical revision.
Authorization context.
Recommended initial limits
Parameter Default
Initial traversal depth 2
Maximum interactive depth 5
Initial nodes 100
Maximum interactive nodes 500
Maximum interactive edges 1,000

Larger analyses should use background jobs or progressive loading.

Acceptance gate

Graph queries return authorized, correctly connected entities within configured limits.

9. Subphase 3.12.4: Graph Explorer UI
   Objective

Create the main visual graph experience.

Layout

Left: Graph Navigator

Saved views.
Entity filters.
Relationship filters.
Search.
Graph layers.

Center: Interactive Graph

Nodes.
Edges.
Impact highlights.
Selection.
Zoom.
Pan.
Minimap.

Right: Context Inspector

Selected entity.
Relationships.
Evidence.
Decisions.
Versions.
AI actions.

Bottom: Analysis Panel

Impact reports.
Path explanations.
Change proposals.
Agent activity.
Acceptance gate

Users can open a graph from any supported product entity and inspect its relationships.

10. Subphase 3.12.5: Node & Edge Visualization
    Objective

Make graph relationships immediately understandable.

Node categories
Research.
Insight.
Opportunity.
Goal.
Decision.
Requirement.
Feature.
Document.
Diagram.
Roadmap item.
Milestone.
Task.
Metric.
Risk.
Visual encoding

Use consistent:

Node shapes.
Colors.
Icons.
Status indicators.
Evidence indicators.
Impact highlighting.
Edge styles

Distinguish:

Recorded relationships.
Inferred relationships.
Dependencies.
Evidence support.
Supersession.
Potential conflicts.

Do not rely on color alone.

Acceptance gate

Users can distinguish entity types and relationship confidence without opening every node.

11. Subphase 3.12.6: Graph Navigation & Interaction
    Objective

Make large product graphs navigable.

Features
Pan.
Zoom.
Fit-to-view.
Expand neighbors.
Collapse branches.
Focus entity.
Multi-select.
Path highlighting.
Breadcrumb navigation.
Back/forward navigation.
Node details.
Open source artifact.
Advanced behavior

Progressive exploration

Initially display a small relevant neighborhood.

Load additional relationships only when requested.

Acceptance gate

Users can explore multi-hop relationships without losing their starting context.

12. Subphase 3.12.7: Graph Filtering & Search
    Objective

Help users focus on relevant product information.

Filters
Entity type.
Status.
Owner.
Priority.
Relationship type.
Verification state.
Date range.
Impact severity.
Source freshness.
Features
Search nodes.
Highlight results.
Hide unrelated nodes.
Save filter presets.
Restore views.
Filter combinations.
Search within visible graph.
Acceptance gate

Filters operate on the correct graph data and do not expose unauthorized entities.

13. Subphase 3.12.8: Relationship Traceability
    Objective

Make product lineage understandable.

Example

User selects:

TASK-042: Implement password reset API

OneSource displays its recorded path to:

Requirement.
Feature.
Decision.
Customer evidence.
Features
Evidence-to-requirement tracing.
Requirement-to-task tracing.
Decision-to-artifact tracing.
Goal-to-initiative tracing.
Task-to-milestone tracing.
Source provenance.
Missing-link indicators.
Acceptance gate

Users can navigate recorded relationship paths and identify where traceability is incomplete.

14. Subphase 3.12.9: Dependency Analysis Engine
    Objective

Analyze structural dependencies across product domains.

Features
Upstream dependencies.
Downstream dependencies.
Blocking chains.
Dependency cycles.
Critical path candidates.
Highly connected entities.
Dependency bottlenecks.
Missing dependencies.
Important distinction

Critical-path calculations require scheduling data.

The graph alone can identify dependency chains, but it cannot reliably calculate delivery-critical paths without duration and scheduling information.

Acceptance gate

Dependency analysis matches the underlying relationship model and does not invent scheduling conclusions.

15. Subphase 3.12.10: Impact Analysis Visualization
    Objective

Visualize the results of Stage 3.11 impact analysis.

Example

Change:

"Remove WhatsApp integration."

Graph highlights:

Changed requirement.
Directly affected tasks.
Related roadmap milestone.
Referencing PRD.
Referencing diagram.
Potentially affected metric.
Impact categories
Changed.
Directly affected.
Indirectly affected.
Potentially affected.
Unaffected.
Requires review.
Features
Impact highlighting.
Impact legend.
Affected entity list.
Path explanations.
Severity filters.
Impact summaries.
Evidence inspection.
Acceptance gate

The graph accurately visualizes the impact report without inventing additional confirmed impacts.

16. Subphase 3.12.11: AI Graph Assistant
    Objective

Allow natural-language graph exploration.

Example prompts
"Show everything connected to authentication."
"Why is this feature on the roadmap?"
"Which tasks depend on this requirement?"
"Find requirements without supporting evidence."
"Explain the impact of removing this feature."
Workflow
Interpret question.
Identify relevant entities.
Generate authorized graph query.
Retrieve graph results.
Explain relationships.
Highlight relevant paths.
Provide source references.
Acceptance gate

AI graph answers correspond to actual graph query results and distinguish inferred relationships.

17. Subphase 3.12.12: AI Relationship Suggestions
    Objective

Identify potentially missing relationships.

Examples
Requirement appears to implement a product goal.
Task description references an unlinked requirement.
PRD section references a decision.
Research finding supports an existing opportunity.
Workflow
Analyze entity content.
Retrieve related candidates.
Propose relationship.
Explain supporting evidence.
Display preview.
Request confirmation.
Create approved relationship.
Critical rule

AI suggestions must not automatically become canonical graph edges.

Acceptance gate

Suggested relationships are reviewable and preserve their evidence and provenance.

18. Subphase 3.12.13: Graph Scenario Simulation
    Objective

Visualize hypothetical product changes.

Scenario operations
Remove feature.
Add requirement.
Change dependency.
Delay milestone.
Replace implementation approach.
Modify scope.
Reverse decision.
Simulation behavior
Clone relevant graph state.
Apply hypothetical operations.
Recalculate structural impacts.
Retrieve domain-specific planning calculations where needed.
Display alternative graph.
Preserve canonical state.
Acceptance gate

Scenarios remain isolated and can be discarded without modifying approved product information.

19. Subphase 3.12.14: Graph State Comparison
    Objective

Compare product states visually.

Comparison types
Before versus after.
Current versus historical.
Approved versus proposed.
Scenario A versus Scenario B.
Product branch comparisons.
Diff categories
Added entity.
Removed entity.
Modified entity.
Added relationship.
Removed relationship.
Changed relationship.
Changed status.
Features
Side-by-side comparison.
Overlay comparison.
Change highlighting.
Diff summary.
Version navigation.
Acceptance gate

Graph comparisons accurately represent recorded differences between selected states.

20. Subphase 3.12.15: Change Proposal Integration
    Objective

Convert graph exploration into actionable change requests.

Example

User selects an affected requirement and chooses:

"Prepare updates for related artifacts."

OneSource:

Retrieves impact context.
Identifies relevant domain services.
Generates structured change operations.
Displays affected entities.
Creates a change request.
Opens the review interface.
Integration

Reuse Stage 3.11 Change Management.

Acceptance gate

Users can initiate valid change requests from graph selections without bypassing approval workflows.

21. Subphase 3.12.16: Approval & Change Application
    Objective

Support safe change execution from the graph interface.

Features
Change preview.
Operation-level approval.
Before-and-after diff.
Permission checks.
Stale-version detection.
Application progress.
Partial-failure reporting.
Audit history.
Important architecture

The graph must not implement its own change-application engine.

It calls the existing Change Management service.

Acceptance gate

Approved changes update canonical product entities, and the graph refreshes to show the resulting state.

22. Subphase 3.12.17: Graph History & Time Travel
    Objective

Visualize historical product relationships.

Features
Historical graph snapshots.
Date or revision selection.
Decision timeline.
Historical dependency paths.
Entity version inspection.
Before-and-after graph comparison.
Superseded relationship visualization.
Example

User asks:

"Show our authentication architecture before social login was removed."

OneSource retrieves the historical entities and relationships recorded at that time.

Acceptance gate

Historical graphs accurately reflect recorded historical states.

23. Subphase 3.12.18: Graph Freshness & Synchronization
    Objective

Keep graph views aligned with canonical product data.

Relevant events
product_entity.created
product_entity.updated
product_entity.archived
relationship.created
relationship.deleted
decision.approved
requirement.updated
roadmap.updated
task.updated
artifact.updated

Features
Event-driven invalidation.
Incremental graph refresh.
Version-aware projections.
Stale-view indicators.
Reconnection.
Cache invalidation.
Background refresh.
Synchronization diagnostics.
Critical behavior

If graph data becomes stale, the UI must indicate that condition rather than presenting outdated relationships as current.

Acceptance gate

Relevant product changes refresh graph projections without duplicate nodes or lost relationships.

24. Subphase 3.12.19: Graph Analytics & Quality
    Objective

Identify structural weaknesses in product knowledge.

Analytics
Requirements without evidence.
Tasks without requirements.
Decisions without rationale.
Roadmap items without goals.
Orphaned entities.
Broken references.
Dependency bottlenecks.
Highly connected entities.
Unreviewed inferred relationships.
Features
Graph health dashboard.
Coverage reports.
Missing-link reports.
Relationship quality checks.
Traceability completeness.
Graph statistics.
Important rule

Graph completeness is not automatically product quality.

A highly connected graph can still contain incorrect or irrelevant relationships.

Acceptance gate

Graph analytics correctly identify seeded missing relationships and broken references.

25. Subphase 3.12.20: Cross-Studio Navigation
    Objective

Make the Impact Graph accessible throughout OneSource.

Entry points
Studio Graph action
Research Show influenced decisions
Ideation Show concept relationships
Requirements Show dependencies and implementation
Roadmap Show affected features and milestones
Task Management Show originating requirements
Decision Intelligence Show decision consequences
Document Studio Show referenced product entities
AI Canvas Show linked canonical knowledge
AI Chat Open graph from AI response
Acceptance gate

Users can open the graph from supported entities and return to their previous workspace context.

26. Subphase 3.12.21: Graph Export & Sharing
    Objective

Share understandable impact analysis.

Export formats
PNG.
SVG.
PDF.
JSON.
CSV relationship report.
Features
Export selected graph.
Export visible graph.
Export impact report.
Include legend.
Include source references.
Include analysis timestamp.
Include graph version.
Read-only sharing.
Security

Shared views must respect authorization and explicitly configured access permissions.

Acceptance gate

Exports accurately represent the selected graph and do not include hidden or unauthorized entities.

27. Subphase 3.12.22: Advanced Graph UX
    Objective

Make graph exploration efficient and visually polished.

Features
Automatic layout.
Progressive expansion.
Collapsible clusters.
Node grouping.
Path highlighting.
Focus mode.
Minimap.
Saved views.
Keyboard shortcuts.
Context menus.
Smooth transitions.
Graph bookmarks.
Impact legends.
AI explanation cards.
High-end addition: Impact Lens

Allow users to switch between perspectives:

Engineering Lens

Requirements.
Tasks.
Technical dependencies.

Product Lens

Goals.
Features.
Decisions.
Roadmaps.

Evidence Lens

Research.
Insights.
Supporting claims.

Delivery Lens

Milestones.
Blockers.
Releases.

These are filtered views of the same underlying graph.

Acceptance gate

Users can switch graph perspectives without changing canonical relationships.

28. Subphase 3.12.23: Security, Performance & Reliability
    Objective

Make the graph usable for realistic product workspaces.

Security
Workspace isolation.
Project authorization.
Entity-level access checks.
Relationship filtering.
Agent tool permissions.
Secure graph exports.
Audit logging.
Reliability
Bounded traversal.
Query timeouts.
Progressive loading.
Cache invalidation.
Event deduplication.
Stale projection detection.
Failure recovery.
Graceful degradation.
Initial performance targets

These are proposed targets for controlled testing.

Operation Target
Direct neighborhood query p95 < 300 ms
Two-hop traversal, small graph p95 < 500 ms
Five-hop bounded traversal p95 < 2 seconds
Render 100 nodes Under 1 second
Render 500 nodes Under 3 seconds
Apply graph filters Under 200 ms locally
Impact highlighting Under 300 ms after analysis
Graph diff, 500 nodes Under 1 second
Export 200-node graph Under 5 seconds
Benchmark datasets

Test:

100 entities.
1,000 entities.
10,000 entities.
100,000 relationships.
Dense dependency clusters.
Deep relationship chains.
Multiple historical versions.
Concurrent updates.
Acceptance gate

Graph queries and rendering meet agreed performance targets without exposing unauthorized information or freezing the interface.

29. Subphase 3.12.24: End-to-End Validation
    Objective

Verify the complete Product Impact Graph experience.

Test scenario: CRM WhatsApp Integration

Step 1: Open

Open the WhatsApp integration requirement.

Select:

"View Impact Graph."

Expected:

Root requirement displayed.
Direct relationships loaded.
Correct entity metadata.

Step 2: Explore

Expand connected decisions, tasks, and roadmap items.

Expected:

Valid relationships.
No duplicate entities.
Correct navigation.

Step 3: Trace

Trace the requirement to customer research.

Expected:

Recorded evidence path.
Source references.
Missing links identified.

Step 4: Ask AI

"Why is this requirement included in the MVP?"

Expected:

Recorded decision.
Supporting evidence.
Relevant graph path highlighted.

Step 5: Analyze impact

"Show what happens if we remove this requirement."

Expected:

Directly affected entities.
Potential indirect impacts.
Clear classification.
Impact report.

Step 6: Simulate

Create a hypothetical removal scenario.

Expected:

Alternative graph state.
Canonical state unchanged.

Step 7: Compare

Compare current and simulated states.

Expected:

Added, removed, and modified entities highlighted.
Correct graph diff.

Step 8: Propose

Generate a change request.

Expected:

Structured operations.
Affected artifacts.
Approval requirements.

Step 9: Approve

Approve selected operations.

Expected:

Authorized approval.
Base-version checks.
Change application through Stage 3.11.

Step 10: Refresh

Inspect the updated graph.

Expected:

New canonical state.
Correct relationships.
Updated versions.

Step 11: Time Travel

View the graph before the change.

Expected:

Historical relationships restored for viewing.
Current state preserved.

Step 12: Export

Export the impact graph and report.

Expected:

Readable diagram.
Correct legend.
Accurate metadata.

Step 13: Security

Attempt unauthorized graph traversal.

Expected:

Restricted entities excluded.
No hidden relationship information leaked. 30. Quality Evaluation

Create a controlled graph dataset containing:

500 product entities.
2,000 relationships.
50 decisions.
100 requirements.
150 tasks.
30 roadmap items.
20 research sources.
20 documents.
20 intentionally missing relationships.
20 invalid relationship candidates.
20 change scenarios.

These are proposed synthetic fixtures.

Evaluation metrics
Metric Initial target
Canonical node identity preservation 100%
Recorded edge correctness 100%
Direct relationship retrieval 100%
Direct impact visualization recall 100%
Graph diff correctness 100% on deterministic fixtures
Unauthorized entity exposure 0
Unauthorized relationship exposure 0
Duplicate canonical nodes 0
Scenario isolation failures 0
Historical graph reconstruction errors 0 on known fixtures

For inferred relationships, measure precision and recall separately.

31. Recommended Execution Order

We'll implement the feature in eight waves.

Wave Subphases Outcome
A: Foundation 3.12.1–3.12.3 Architecture, projection model, graph queries
B: Visualization 3.12.4–3.12.7 Graph UI, nodes, navigation, filtering
C: Intelligence 3.12.8–3.12.12 Traceability, dependencies, impact, AI
D: Simulation 3.12.13–3.12.14 Scenarios and graph comparison
E: Change Integration 3.12.15–3.12.18 Proposals, approvals, history, synchronization
F: Product Integration 3.12.19–3.12.20 Analytics and cross-studio navigation
G: Polish 3.12.21–3.12.23 Export, UX, security, performance
H: Validation 3.12.24 Complete E2E verification
Continuous integration rule

At the end of every wave:

The graph remains functional.
Existing OneSource features remain operational.
Graph queries enforce authorization.
Canonical Product Brain data remains authoritative.
AI suggestions remain distinguishable from recorded relationships.
Automated tests pass.
Documentation reflects implemented behavior. 32. Stage 3.12 Definition of Done
Graph foundation
Graph projection model.
Authorized graph queries.
Interactive graph UI.
Node and edge rendering.
Graph navigation.
Search and filtering.
Intelligence
Relationship traceability.
Dependency analysis.
Impact visualization.
AI graph assistant.
Relationship suggestions.
Graph analytics.
Change management
Scenario simulation.
Graph comparison.
Change proposals.
Approval integration.
Safe change application.
Historical graph views.
Event-driven synchronization.
Integration
Product Brain.
Decision Intelligence.
Requirements Studio.
Roadmap Studio.
Task Management.
Document Studio.
AI Canvas.
AI Chat.
Quality
Security tests passing.
Integration tests passing.
E2E tests passing.
Performance benchmarks recorded.
Visual regression tests passing.
Existing feature regression tests passing.
Documentation updated. 33. What We'll Defer

Stage 3.12 will not implement:

A separate graph database without demonstrated need.
Unrestricted graph-wide autonomous changes.
Automatic approval of inferred relationships.
Full enterprise portfolio graphs.
Production code dependency analysis.
Complex organizational governance graphs.
Automatic external system synchronization.

These can be evaluated later.

34. Integration With Future Features
    Future feature Product Impact Graph contribution
    Presentation Studio Visual impact summaries
    Analytics Studio Decision-to-outcome relationships
    Collaboration Shared impact reviews
    External Integrations Cross-tool dependency visibility
    Product Branches Alternative product-state comparisons
    Portfolio Intelligence Cross-project impact analysis
35. Final Stage 3.12 Summary
    Item Decision
    Feature AI Product Impact Graph
    Subphases 24
    Canonical data Product Brain
    Graph rendering React Flow
    Layout ELK.js
    Backend Existing NestJS services
    Relationship storage PostgreSQL
    AI Existing Agent Runtime
    Signature capability Interactive change impact exploration
    Change execution Existing Decision Intelligence
    Advanced capability Impact Lens + Graph Time Travel
    Next feature Stage 3.13, AI Presentation Studio
    Immediate Next Task: 3.12.1, Impact Graph Architecture

We'll begin with:

Audit Product Brain and Relationship Engine contracts.
Define graph projection schemas.
Establish authorized graph query interfaces.
Define node and edge visualization contracts.
Design bounded traversal rules.
Integrate Decision Intelligence impact reports.
Define scenario and comparison interfaces.
Establish graph freshness contracts.
Define AI graph tool permissions.
Implement architecture and authorization tests.
My final recommendation

Four capabilities deserve particular attention:

Accurate relationships: The graph must represent real recorded product connections.
Explainable impact: Users must understand why an artifact is considered affected.
Safe simulation: Hypothetical changes must never modify approved product state.
Controlled execution: Approved changes must flow through existing domain and governance services.

Our completion goal: A user can select any product entity, explore its connections, understand the consequences of a proposed change, compare alternatives, and safely coordinate approved updates across OneSource.

This feature makes the central promise of OneSource visible:

Everything is connected, and every meaningful change can be understood.

Stage 3.12 is fully planned. Implementation and validation remain pending.

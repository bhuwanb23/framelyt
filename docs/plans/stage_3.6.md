OneSource PM: Stage 3.6, AI Canvas & Diagram Studio
Complete End-to-End Feature Development Blueprint

Project: OneSource PM
Stage: 3, Feature-by-Feature Development
Feature: 3.6, AI Infinite Canvas & Diagram Studio
Previous Feature: 3.5, AI Research Agent
Status: Ready for implementation
Next Feature: 3.7, Ideation & Innovation Studio

Bhuwan, this is one of the most important visual features of OneSource.

We are not building a simple whiteboard or an AI diagram generator.

We're building an AI-native visual product workspace where humans and agents can think, explore, design, connect, and modify product ideas visually.

Think of the flexibility of Miro, the editable diagrams of Lucidchart, and the AI interaction of Cursor, all connected to the OneSource Product Brain.

The key difference is that the canvas will understand product entities, not just shapes and arrows.

1. What We're Building

Imagine opening OneSource and asking:

"Create a complete user journey for our healthcare appointment-booking product, including registration, doctor discovery, appointment selection, payment, confirmation, and cancellation."

OneSource should:

Understand the active product.
Retrieve relevant requirements and research.
Identify the journey stages.
Generate an editable visual diagram.
Arrange elements automatically.
Connect related steps.
Link nodes to Product Brain entities.
Allow manual editing.
Let AI modify selected sections.
Identify missing or conflicting steps.
Save the canvas as a versioned artifact.
Export or embed it in documents.
Detect when linked requirements change.
Propose relevant diagram updates.

Signature capability: Living Canvas.

The canvas isn't just a visual representation. It is a connected interface to the product's knowledge and decisions.

2. Canvas Experience

The AI Canvas should support three primary working environments.

Environment Purpose
Freeform Canvas Brainstorming, sticky notes, mind maps, exploration
Structured Diagram Editor Flowcharts, architecture diagrams, user flows, dependencies
Product Knowledge Canvas Visualize requirements, decisions, research, and relationships

All three should use a shared artifact and context model, while allowing different editing behaviors.

AI interaction modes

Ask

Explain selected nodes.
Analyze a diagram.
Identify gaps.
Retrieve supporting evidence.

Plan

Propose diagram structures.
Suggest improvements.
Plan transformations.

Agent

Generate diagrams.
Add or modify nodes.
Connect elements.
Create related artifacts.
Propose updates.

Agent changes must be reviewable before affecting approved content.

3. Technical Architecture

We'll extend the existing OneSource platform.

Recommended technology direction
Component Technology Responsibility
Freeform canvas tldraw Infinite whiteboard interactions
Structured diagrams React Flow Node-edge diagrams
Layout engine ELK.js / Dagre Automatic graph layout
Frontend Next.js + React Canvas UI
Backend NestJS Canvas APIs and domain logic
Storage Existing Artifact Engine Canvas persistence and revisions
Product Brain Existing knowledge services Linked product entities
AI Existing Agent Runtime Generation and editing
Events Existing Event System Change awareness
Export SVG/PNG/PDF renderers Portable outputs
Important architectural decision

I recommend two specialized rendering engines behind one Canvas Studio interface.

Why?

tldraw is well suited to freeform whiteboarding.
React Flow is well suited to structured node-edge editing.
Trying to force both interaction models into one engine may create unnecessary complexity.

However, both engines should share:

Canvas metadata.
Artifact identity.
Product references.
AI operation contracts.
Revision history.
Permissions.
Export interfaces.

We must verify library licensing and compatibility before locking the implementation.

4. Complete Stage 3.6 Roadmap

We'll divide this feature into 22 subphases.

Subphase Name Deliverable
3.6.1 Canvas Architecture Unified visual artifact contracts
3.6.2 Canvas Domain & Data Model Persistent visual artifacts
3.6.3 Infinite Canvas Foundation Freeform whiteboard
3.6.4 Structured Diagram Engine Editable node-edge diagrams
3.6.5 Canvas IDE Integration Native workspace experience
3.6.6 Visual Elements & Components Shapes, cards, connectors
3.6.7 Diagram Template Library Product diagram templates
3.6.8 AI Diagram Generation Prompt-to-diagram
3.6.9 AI Canvas Editing Natural-language visual changes
3.6.10 Selection-Aware AI AI operations on selected elements
3.6.11 Product Brain Linking Connected visual entities
3.6.12 Living Canvas Intelligence Change-aware diagrams
3.6.13 Visual-to-Artifact Conversion Canvas to documents and tasks
3.6.14 Artifact-to-Canvas Conversion Documents to diagrams
3.6.15 Canvas Versioning & Branching History and alternatives
3.6.16 Collaboration & Comments Shared visual reviews
3.6.17 Auto Layout & Diagram Quality Readable visual structures
3.6.18 Canvas Export & Embedding PNG, SVG, PDF, document embeds
3.6.19 AI Visual Critique Diagram quality analysis
3.6.20 Advanced Canvas UX High-end editing experience
3.6.21 Security, Performance & Reliability Production hardening
3.6.22 End-to-End Validation Complete feature verification 5. Subphase 3.6.1: Canvas Architecture
Objective

Design a unified architecture supporting both freeform canvases and structured diagrams.

Implementation units

3.6.1.1: Audit existing platform

Review:

Artifact Engine.
Product Brain.
Agent Runtime.
Editor Registry.
Document Studio.
Event System.
Approval Engine.

3.6.1.2: Define canvas types

FREEFORM
FLOWCHART
USER_FLOW
MIND_MAP
USER_JOURNEY
ARCHITECTURE
DEPENDENCY_GRAPH
OPPORTUNITY_TREE
PROCESS_MAP
CUSTOM

3.6.1.3: Define canvas service contracts

interface CanvasService {
create(input: CreateCanvasInput): Promise<CanvasArtifact>;

get(id: string): Promise<CanvasArtifact>;

update(
id: string,
input: UpdateCanvasInput
): Promise<CanvasArtifact>;

getVersions(id: string): Promise<CanvasVersion[]>;

restore(
id: string,
version: number
): Promise<CanvasArtifact>;

export(
id: string,
format: CanvasExportFormat
): Promise<ExportJob>;
}

Production operations must enforce authorization and expected revision checks.

3.6.1.4: Define renderer adapters

Canvas Studio
├── Freeform Renderer
├── Structured Diagram Renderer
├── AI Operation Layer
├── Product Reference Layer
├── Versioning Adapter
└── Export Adapter

3.6.1.5: Define visual operation contracts

Operations include:

Add element.
Remove element.
Update element.
Connect elements.
Disconnect elements.
Group elements.
Move elements.
Change layout.
Link product entity.
Acceptance gate

The architecture supports both renderer types without duplicating persistence, authorization, or AI execution.

6. Subphase 3.6.2: Canvas Domain & Data Model
   Objective

Create a versioned visual artifact model.

Core entities
Entity Purpose
Canvas Visual workspace metadata
CanvasRevision Immutable version
CanvasElement Shape, card, node, or visual item
CanvasConnection Relationship between elements
CanvasGroup Logical grouping
CanvasReference Link to Product Brain entity
CanvasComment Review feedback
CanvasProposal Proposed AI change
Canvas metadata
Canvas ID.
Workspace ID.
Project ID.
Artifact ID.
Canvas type.
Renderer type.
Title.
Status.
Current revision.
Creator.
Last editor.
Timestamps.
Visual element model
interface CanvasElement {
id: string;
type: string;

position: {
x: number;
y: number;
};

size?: {
width: number;
height: number;
};

content: Record<string, unknown>;

productEntityId?: string;
}

Renderer-specific content should use validated discriminated schemas.

Important design rule

Do not assume every canvas object is a graph node.

Freeform drawings, images, and annotations require different representations.

Acceptance gate

Both freeform and structured canvases can be saved, restored, and versioned.

7. Subphase 3.6.3: Infinite Canvas Foundation
   Objective

Build the freeform whiteboard experience.

Features
Infinite pan and zoom.
Shapes.
Sticky notes.
Text.
Freehand drawing.
Connectors.
Images.
Selection.
Multi-selection.
Grouping.
Alignment.
Copy/paste.
Undo/redo.
Drag-and-drop.
Canvas background options.
Fit-to-content.
Minimap or navigation overview.
Interaction requirements
Smooth pointer interactions.
Touch and trackpad support.
Keyboard shortcuts.
Predictable selection behavior.
Large canvas navigation.
Acceptance gate

Users can brainstorm freely, save their canvas, reload it, and continue editing without losing content.

8. Subphase 3.6.4: Structured Diagram Engine
   Objective

Build an editable diagram environment.

Supported diagrams
Flowcharts.
User flows.
Process diagrams.
System architecture diagrams.
Dependency graphs.
Decision trees.
Opportunity trees.
Mind maps.
Sequence diagrams, through a suitable specialized representation.
Features
Nodes and edges.
Typed connectors.
Connection handles.
Edge labels.
Node properties.
Nested groups.
Auto layout.
Manual layout.
Diagram validation.
Custom node types.
Zoom and pan.
Minimap.
Undo/redo.
Important distinction

Not every diagram type fits a simple node-edge model.

Sequence diagrams and complex architecture views may need specialized schemas or renderers.

Acceptance gate

Users can create, edit, connect, and persist structured diagrams.

9. Subphase 3.6.5: Canvas IDE Integration
   Objective

Make Canvas Studio a native editor in OneSource.

Integration points
Project Explorer.
Editor Registry.
Tab System.
Command Palette.
Global Search.
AI Assistant.
Activity Center.
Artifact Engine.
Commands
canvas.create
canvas.open
canvas.rename
canvas.duplicate
canvas.save
canvas.export
canvas.generateWithAI
canvas.showHistory
canvas.linkEntity

Acceptance gate

Users can open multiple canvases, switch tabs, and resume their previous working session.

10. Subphase 3.6.6: Visual Elements & Components
    Objective

Create a reusable visual component library.

Elements

Basic

Rectangle.
Circle.
Diamond.
Arrow.
Text.
Sticky note.
Image.

Product-specific

Requirement card.
Feature card.
Decision card.
Research insight card.
Opportunity card.
Task card.
Milestone card.
Metric card.
Risk card.

Advanced

Swimlanes.
Containers.
Frames.
Tables.
Timelines.
Status badges.
Evidence indicators.
Product card behavior

A requirement card should display:

Requirement title.
Status.
Priority.
Owner, if assigned.
Linked source count.
Current version.
Acceptance gate

Elements are editable, accessible, persist correctly, and render consistently.

11. Subphase 3.6.7: Diagram Template Library
    Objective

Help users create common product diagrams quickly.

Initial templates
User journey.
User flow.
Feature dependency map.
Opportunity solution tree.
Product architecture.
Customer experience map.
Stakeholder map.
Process flow.
Decision tree.
Mind map.
Impact-effort matrix.
Service blueprint.
Features
Template gallery.
Template preview.
Custom templates.
Template variables.
Workspace templates.
AI-assisted template completion.
Acceptance gate

A user can create a fully editable diagram from a template.

12. Subphase 3.6.8: AI Diagram Generation
    Objective

Generate structured, editable diagrams from natural language.

Example

User:

"Create a user flow for booking a doctor appointment."

Generation pipeline
Analyze request.
Identify diagram type.
Retrieve product context.
Extract required elements.
Generate structured diagram JSON.
Validate schema.
Validate connections.
Apply layout.
Render preview.
Save draft.
AI output contract
interface GeneratedDiagram {
diagramType: string;
nodes: DiagramNode[];
edges: DiagramEdge[];
assumptions: string[];
sourceReferences: string[];
}

Critical requirement

The AI must generate editable structure, not merely an image of a diagram.

Generated diagrams should remain fully editable.

Acceptance gate

The agent generates a valid diagram with editable nodes and connections, and unsupported assumptions are identified.

13. Subphase 3.6.9: AI Canvas Editing
    Objective

Allow natural-language modification of existing diagrams.

Examples
"Add a cancellation flow."
"Move payment after appointment confirmation."
"Group these steps by user role."
"Highlight the critical path."
"Remove the duplicate verification step."
"Simplify this architecture."
Implementation

AI returns structured operations:

ADD_NODE
UPDATE_NODE
DELETE_NODE
ADD_EDGE
DELETE_EDGE
MOVE_NODE
GROUP_ELEMENTS
UPDATE_LAYOUT

Safety
Validate element IDs.
Validate operation schemas.
Check base revision.
Preview changes.
Require approval for protected artifacts.
Acceptance gate

AI can modify a diagram without replacing the entire canvas or destroying unrelated elements.

14. Subphase 3.6.10: Selection-Aware AI
    Objective

Make AI understand the user's visual selection.

Features
Selected-node context.
Selected-edge context.
Group context.
Multi-selection analysis.
Selection-specific prompts.
Context chips.
AI action toolbar.
Example

User selects three onboarding steps.

Prompt:

"Identify missing edge cases in this flow."

The AI analyzes only the selected flow and relevant connected context.

Acceptance gate

AI operations target the intended selected elements and preserve unrelated canvas content.

15. Subphase 3.6.11: Product Brain Linking
    Objective

Connect visual elements to canonical product knowledge.

Features
Link node to requirement.
Link card to decision.
Link insight to research.
Link task to feature.
Link milestone to roadmap.
Open linked entity.
View source evidence.
Show entity status.
Display broken references.
Reference model

Each linked element stores:

Product entity ID.
Entity type.
Referenced version.
Link behavior.
Last synchronized version.
Link behavior

Support:

Live reference: Displays current approved entity information.

Pinned reference: Displays a specific historical version.

Acceptance gate

A canvas element can reference a real requirement and navigate to its canonical record.

16. Subphase 3.6.12: Living Canvas Intelligence
    Objective

Detect when product changes affect diagrams.

Example

A requirement changes:

"Users must verify their email."

New requirement:

"Email verification is optional."

The linked user-flow diagram still contains a mandatory verification step.

OneSource should:

Detect the requirement update.
Identify the linked canvas node.
Determine whether the flow may be outdated.
Generate a proposed correction.
Highlight the affected node.
Request approval.
Apply approved changes.
Preserve revision history.
Features
Stale-node detection.
Dependency-aware impact analysis.
Suggested updates.
Change previews.
Review queue.
Version tracking.
Conflict detection.
Acceptance gate

A changed requirement produces a relevant diagram review suggestion without modifying unrelated elements.

17. Subphase 3.6.13: Visual-to-Artifact Conversion
    Objective

Turn visual thinking into actionable product artifacts.

Conversions
Canvas input Output
Mind map Structured feature list
User flow User stories
Process diagram Functional requirements
Opportunity tree Opportunity assessment
Architecture diagram Technical specification draft
Feature dependency graph Roadmap candidates
Sticky-note cluster Research themes
Journey map Product improvement opportunities
Workflow
Select diagram or elements.
Choose conversion.
Retrieve relevant context.
Generate structured draft.
Preview result.
Confirm creation.
Link new artifact to source canvas.
Acceptance gate

Generated artifacts preserve references to the originating canvas elements.

18. Subphase 3.6.14: Artifact-to-Canvas Conversion
    Objective

Generate visual representations from existing product information.

Examples
PRD → Feature map.
Requirements → Dependency diagram.
Research findings → Opportunity tree.
Roadmap → Timeline visualization.
Decisions → Decision tree.
User stories → User flow.
Important behavior

Generated diagrams must distinguish:

Explicitly recorded relationships.
AI-inferred relationships.
Missing relationships.
Acceptance gate

A document or structured artifact can produce an editable diagram with traceable source references.

19. Subphase 3.6.15: Canvas Versioning & Branching
    Objective

Support experimentation without losing previous work.

Features
Automatic revisions.
Named snapshots.
Version history.
Restore previous revision.
Compare versions.
Branch canvas.
Compare alternatives.
Merge selected changes.
Example

Create:

onboarding-simple
onboarding-enterprise

Compare the flows before selecting one.

Implementation rule

Use the existing Artifact Versioning Engine.

Branching must not create an independent, incompatible revision system.

Acceptance gate

Users can create alternative diagrams and restore historical revisions safely.

20. Subphase 3.6.16: Collaboration & Comments
    Objective

Support collaborative visual reviews.

Features
Comments on elements.
Threaded replies.
Mentions.
Review requests.
Approval workflows.
Activity history.
Shared viewing.
Role-based editing.
Real-time collaboration

If introduced in this feature, use a conflict-aware synchronization model such as Yjs.

However, real-time multiplayer editing should be treated as a separate integration milestone because it introduces additional complexity.

Acceptance gate

Users can review and comment on canvases without corrupting visual content or bypassing permissions.

21. Subphase 3.6.17: Auto Layout & Diagram Quality
    Objective

Make generated diagrams readable and professionally arranged.

Features
Hierarchical layout.
Tree layout.
Directed graph layout.
Swimlane layout.
Alignment.
Spacing.
Edge routing.
Overlap reduction.
Fit-to-content.
Layout presets.
Quality checks
Disconnected nodes.
Duplicate nodes.
Invalid edges.
Overlapping elements.
Unreadable labels.
Excessive edge crossings.
Missing start/end nodes where applicable.
Important principle

Automatic layout must not overwrite intentional manual arrangements without user approval.

Acceptance gate

Generated diagrams are readable, editable, and free from major unintended overlaps.

22. Subphase 3.6.18: Canvas Export & Embedding
    Objective

Make visual artifacts reusable outside Canvas Studio.

Export formats
PNG.
SVG.
PDF.
JSON.
Mermaid, for supported structured diagrams.
Features
Export full canvas.
Export selection.
Transparent background.
Resolution options.
Page fitting.
Print layout.
Embed in documents.
Embed in presentations.
Shareable preview.
Integration

Use Stage 3.4 Document Studio for document embedding.

Acceptance gate

Exported diagrams preserve supported visual content, remain readable, and match the intended canvas region.

23. Subphase 3.6.19: AI Visual Critique
    Objective

Allow AI to evaluate diagrams and suggest improvements.

Analysis categories
Missing steps.
Invalid dependencies.
Unclear transitions.
Duplicate flows.
Contradictory paths.
Accessibility concerns.
Requirement coverage.
User experience friction.
Technical feasibility concerns.
Example

User:

"Review this appointment booking flow and identify missing edge cases."

AI might suggest investigating:

Payment failure.
Appointment unavailability.
Cancellation.
Rescheduling.
Network interruption.

These are candidate edge cases, not verified product requirements.

Acceptance gate

The critique identifies meaningful issues and links suggestions to diagram elements or product evidence.

24. Subphase 3.6.20: Advanced Canvas UX
    Objective

Make Canvas Studio feel polished and efficient.

Features
Command palette integration.
Contextual toolbars.
Keyboard shortcuts.
Quick-add menu.
Smart alignment guides.
Multi-selection actions.
Layer management.
Search within canvas.
Focus mode.
Presentation mode.
Fullscreen mode.
Minimap.
Zoom controls.
Custom themes.
Canvas thumbnails.
Recent canvases.
AI-specific UX
Floating AI prompt.
Selected-element AI actions.
AI-generated change preview.
Agent activity overlay.
Context inspection.
One-click artifact conversion.
Acceptance gate

Users can complete common diagram workflows efficiently without navigating through multiple unrelated screens.

25. Subphase 3.6.21: Security, Performance & Reliability
    Objective

Ensure Canvas Studio performs reliably with complex visual artifacts.

Security
Workspace authorization.
Canvas-level permissions.
Input validation.
Safe SVG handling.
Image upload restrictions.
Agent operation validation.
Secure export.
Audit logging.
Reliability
Autosave.
Revision conflict handling.
Recovery from failed saves.
Background export jobs.
Idempotent AI operations.
Large-canvas handling.
Error boundaries.
Performance targets

Initial engineering targets:

Operation Target
Canvas initial load p95 < 2 seconds
Pan and zoom Near 60 FPS on representative hardware
Add or move element Under 100 ms local response
Save small canvas p95 < 1 second
AI operation preview Under 500 ms after generation
Export 100-node diagram Under 5 seconds
Relationship lookup p95 < 500 ms
Benchmark datasets

Test:

50 elements.
200 elements.
1,000 elements.
5,000 elements.
Dense relationship graphs.
Large image-heavy canvases.

Do not assume every diagram engine can handle all sizes equally well.

Acceptance gate

Representative canvases meet agreed performance targets without data loss or major interaction failures.

26. Subphase 3.6.22: End-to-End Validation
    Objective

Verify the complete Canvas Studio experience.

Test scenario: Healthcare Appointment Platform

Step 1: Create

Create a new user-flow canvas.

Expected:

Canvas artifact created.
Editor opens.
Initial revision saved.

Step 2: Generate

Ask:

"Generate a patient appointment-booking flow."

Expected:

Structured nodes and edges.
Editable elements.
Readable layout.
Assumptions identified.

Step 3: Modify

Ask:

"Add appointment rescheduling."

Expected:

New nodes and connections.
Existing flow preserved.
Diff preview available.

Step 4: Link

Connect the booking confirmation node to a canonical requirement.

Expected:

Product Brain reference stored.
Entity navigation works.

Step 5: Change

Update the linked requirement.

Expected:

Canvas reference becomes stale where applicable.
Relevant node highlighted.
Suggested update generated.

Step 6: Approve

Approve the proposed change.

Expected:

Canvas updated.
New revision created.
Audit event recorded.

Step 7: Convert

Convert the flow into user stories.

Expected:

Draft stories generated.
Source canvas references preserved.

Step 8: Embed

Embed the diagram in a PRD.

Expected:

Correct rendering.
Reference remains valid.
Version behavior works.

Step 9: Export

Export PNG, SVG, and PDF.

Expected:

Correct content.
Readable labels.
No unintended clipping.

Step 10: Restore

Restore an earlier revision.

Expected:

Historical content recovered.
New revision recorded.

Step 11: Security

Attempt unauthorized access.

Expected:

Access denied.
No content exposed. 27. Testing Strategy
Test type Coverage
Unit Canvas schemas, operations, layout utilities
Component Toolbars, nodes, panels
API integration Persistence, versions, permissions
AI integration Diagram generation and editing
Product Brain References and stale detection
E2E Full canvas workflow
Visual regression Layout and rendering
Performance Large-canvas benchmarks
Security Unauthorized access, malicious content
Critical tests
AI references nonexistent node IDs.
AI generates invalid edges.
User edits while an AI proposal is pending.
Two users modify the same revision.
A linked requirement is archived.
An image fails to load.
A large diagram exceeds rendering limits.
A canvas export job fails.
A diagram contains cyclic dependencies.
A restored revision requires re-indexing. 28. Recommended Execution Order

We'll implement the feature in eight waves.

Wave Subphases Outcome
A 3.6.1–3.6.2 Architecture and persistence
B 3.6.3–3.6.6 Canvas engines, IDE integration, elements
C 3.6.7–3.6.10 Templates and AI editing
D 3.6.11–3.6.12 Product Brain and Living Canvas
E 3.6.13–3.6.15 Conversions, versioning, branching
F 3.6.16–3.6.18 Collaboration, layout, export
G 3.6.19–3.6.21 AI critique, UX, hardening
H 3.6.22 Final validation

Continuous integration rule: Every wave must leave Canvas Studio functional, with automated tests passing and no regressions in previously completed OneSource features.

29. Stage 3.6 Definition of Done
    Canvas foundation
    Freeform canvas working.
    Structured diagram editor working.
    Canvas artifacts persisted.
    IDE integration complete.
    Templates available.
    AI capabilities
    Prompt-to-diagram generation.
    Natural-language editing.
    Selection-aware AI.
    Structured AI operations.
    AI visual critique.
    Product intelligence
    Product Brain references.
    Living Canvas change detection.
    Diagram-to-artifact conversion.
    Artifact-to-diagram conversion.
    Evidence traceability.
    Lifecycle
    Version history.
    Revision restoration.
    Branching.
    Comments and reviews.
    Export and embedding.
    Quality
    Security tests passing.
    AI operation tests passing.
    Visual regression tests passing.
    Performance benchmarks recorded.
    E2E tests passing.
    Existing features unaffected.
    Documentation updated.
30. Integration With Future Features
    Feature Canvas integration
    Ideation Studio Mind maps, opportunity trees
    Requirements Studio User flows, requirement maps
    Roadmap Studio Dependency diagrams
    Task Management Workflow visualization
    Decision Intelligence Decision trees and impact graphs
    Presentation Studio Embedded editable diagrams
    Analytics Studio Product outcome maps
    Product Branches Alternative visual product directions
31. Final Stage 3.6 Summary
    Item Decision
    Feature AI Infinite Canvas & Diagram Studio
    Subphases 22
    Freeform engine tldraw
    Structured engine React Flow
    Layout ELK.js / Dagre
    Storage Existing Artifact Engine
    AI Existing Agent Runtime
    Intelligence Product Brain
    Signature capability Living Canvas
    Output Editable diagrams and product artifacts
    Export PNG, SVG, PDF, JSON
    Next feature Stage 3.7, Ideation Studio
    Immediate Next Task: 3.6.1, Canvas Architecture

We'll begin with:

Auditing existing Stage 2 and Stage 3 contracts.
Defining canvas artifact schemas.
Designing freeform and structured renderer adapters.
Defining AI visual operation contracts.
Establishing Product Brain reference models.
Integrating artifact versioning.
Defining export interfaces.
Creating initial architecture tests.
My final recommendation

There are three capabilities we must get right:

Editable AI generation: AI produces real, editable diagrams rather than static pictures.
Selection-aware editing: AI can change one part of a diagram without rebuilding everything.
Living Canvas: Visual elements remain connected to product requirements, evidence, and decisions.

If these three work exceptionally well, Canvas Studio will become one of OneSource's strongest features.

Stage 3.6 is now fully planned. Implementation and validation remain pending.

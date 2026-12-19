OneSource PM: Stage 3.7, AI Ideation & Innovation Studio
Complete End-to-End Feature Development Plan

Project: OneSource PM
Stage: 3, Feature-by-Feature Development
Feature: 3.7, Ideation Studio
Previous Feature: 3.6, AI Canvas & Diagram Studio
Next Feature: 3.8, Requirements Management
Status: Planned, implementation pending

Bhuwan, we're now building the feature that transforms OneSource from a product documentation and research environment into a genuine AI-powered product innovation workspace.

The Ideation Studio should let users start with anything, from a vague thought to a well-researched opportunity, and progressively develop it into a validated product concept.

Our objective: Build a complete environment for brainstorming, exploring, challenging, comparing, validating, and developing product ideas with AI agents.

One important distinction: the studio should help users make better decisions, not automatically declare an idea good or bad.

1. What We're Building

Imagine opening OneSource and entering:

"I want to build a cloud platform for small businesses, but I don't know exactly what it should offer."

OneSource should:

Capture the raw idea without forcing a rigid template.
Understand the user's goals and constraints.
Retrieve relevant research from the Product Brain.
Ask useful clarification questions.
Generate multiple distinct product directions.
Explain the reasoning behind each direction.
Identify assumptions and uncertainties.
Create visual concept maps.
Compare alternatives.
Challenge weaknesses using evidence.
Propose validation experiments.
Allow the user to refine individual concepts.
Preserve the history of idea evolution.
Convert selected concepts into product briefs, requirements, and roadmap candidates.
Signature experience

One raw idea → Multiple possibilities → Evidence-backed comparison → Refined concept → Actionable product direction.

Unlike a generic brainstorming chatbot, OneSource preserves the structure, alternatives, reasoning, and evolution of the ideas.

2. Core Ideation Experience

The studio will support six working modes.

Mode Purpose
Explore Understand and expand an initial idea
Brainstorm Generate alternative solutions
Challenge Critically evaluate ideas and assumptions
Compare Assess concepts against shared criteria
Validate Design experiments to test uncertainty
Develop Turn selected ideas into product artifacts

These are Ideation Studio workflows built on the existing Ask, Plan, and Agent Runtime.

We should not introduce six independent AI execution systems.

3. Recommended Architecture

We'll extend the existing OneSource platform.

Component Responsibility
Ideation Domain Ideas, concepts, alternatives, evaluations
AI Agent Runtime Brainstorming, analysis, critique
Product Brain Persistent product context and evidence
Research Agent Market and competitor investigation
AI Canvas Mind maps and opportunity trees
Document Studio Product briefs and concept documents
Artifact Engine Persistence and version history
Workflow Engine Reviews and approvals
Event System Change tracking
IDE Workspace Native user experience
Core architectural rule

An idea is a first-class product entity, not merely a chat message or document.

This allows ideas to be linked to research, decisions, diagrams, requirements, and other ideas.

4. Complete Stage 3.7 Roadmap

We'll divide this feature into 20 subphases.

Subphase Name Primary deliverable
3.7.1 Ideation Architecture Domain and service contracts
3.7.2 Idea & Concept Data Model Persistent structured ideas
3.7.3 Ideation Workspace Native IDE interface
3.7.4 Idea Capture Engine Raw idea ingestion
3.7.5 AI Idea Exploration Context-aware idea expansion
3.7.6 AI Brainstorming Engine Diverse solution generation
3.7.7 Concept Development Engine Structured product concepts
3.7.8 Idea Branching & Alternatives Parallel idea exploration
3.7.9 AI Challenge Mode Critical concept evaluation
3.7.10 Idea Comparison Engine Side-by-side evaluation
3.7.11 Opportunity & Prioritization Evidence-aware ranking
3.7.12 Hypothesis & Assumption Engine Explicit uncertainty tracking
3.7.13 Concept Validation Planner Testable validation experiments
3.7.14 AI Canvas Integration Visual ideation
3.7.15 Research & Product Brain Integration Evidence-backed concepts
3.7.16 Idea-to-Artifact Conversion Product briefs, requirements, plans
3.7.17 Idea Evolution & Decision History Versioning and traceability
3.7.18 Collaboration & Review Team ideation workflows
3.7.19 Security, Reliability & UX Production hardening
3.7.20 End-to-End Validation Complete feature verification 5. Subphase 3.7.1: Ideation Architecture
Objective

Define the architecture and integration boundaries.

Implementation units

3.7.1.1: Audit existing capabilities

Review:

Product Brain entity model.
Research Agent.
AI Canvas.
Document Studio.
Agent Runtime.
Artifact Engine.
Versioning.
Approval workflows.

3.7.1.2: Define domain boundaries

Separate:

Raw ideas.
Structured concepts.
Alternatives.
Assumptions.
Evidence.
Evaluations.
Experiments.
Decisions.

3.7.1.3: Define service contracts

interface IdeationService {
createIdea(input: CreateIdeaInput): Promise<Idea>;

exploreIdea(
ideaId: string,
request: ExplorationRequest
): Promise<ExplorationResult>;

generateAlternatives(
ideaId: string,
options: BrainstormOptions
): Promise<Concept[]>;

evaluateConcept(
conceptId: string,
criteria: EvaluationCriteria
): Promise<ConceptEvaluation>;

createValidationPlan(
conceptId: string
): Promise<ValidationPlan>;

convertConcept(
conceptId: string,
target: ArtifactType
): Promise<Artifact>;
}

Production services must include authorization context and version checks.

3.7.1.4: Define domain events

idea.created
idea.updated
concept.generated
concept.evaluated
concept.selected
hypothesis.created
experiment.proposed
idea.converted

Acceptance gate

The architecture reuses existing platform services and supports the complete idea lifecycle.

6. Subphase 3.7.2: Idea & Concept Data Model
   Objective

Create persistent, structured ideation entities.

Core entities
Entity Purpose
Idea Original product thought
Concept Structured solution direction
ConceptVariant Alternative implementation or positioning
IdeaBranch Independent exploration path
Assumption Unverified belief
Hypothesis Testable proposition
Evaluation Assessment against criteria
Experiment Validation activity
ConceptDecision Selected or rejected direction
Idea fields
ID.
Workspace ID.
Project ID.
Title.
Raw description.
Problem area.
Target audience.
Constraints.
Status.
Creator.
Timestamps.
Version.
Concept fields
Problem.
Target users.
Proposed solution.
Value proposition.
Key capabilities.
Differentiation hypothesis.
Supporting evidence.
Assumptions.
Risks.
Open questions.
Lifecycle
RAW
EXPLORING
STRUCTURED
UNDER_REVIEW
VALIDATING
SELECTED
REJECTED
ARCHIVED

Acceptance gate

Ideas and concepts can be independently created, revised, linked, and retrieved.

7. Subphase 3.7.3: Ideation Workspace
   Objective

Create a dedicated ideation experience inside the IDE.

Main layout

Left: Idea Explorer

Idea collections.
Active concepts.
Branches.
Saved alternatives.
Experiments.
Archived ideas.

Center: Ideation Workbench

Idea description.
Concept cards.
Comparison tables.
Assumptions.
Evaluation results.
Validation plans.

Right: AI Ideation Assistant

Brainstorming.
Challenge Mode.
Follow-up questions.
Context references.
Agent activity.
Views
Idea overview.
Concept board.
Comparison view.
Assumption map.
Validation board.
Evolution timeline.
Acceptance gate

Users can navigate and manage ideas without leaving the OneSource IDE.

8. Subphase 3.7.4: Idea Capture Engine
   Objective

Accept ideas without forcing users to structure them manually.

Supported inputs
Freeform text.
Voice transcript.
Research insight.
Customer feedback.
Existing document.
Canvas selection.
AI conversation.
Imported notes.
Features
Quick capture.
Idea inbox.
Automatic title suggestions.
Problem extraction.
Constraint extraction.
Duplicate idea suggestions.
Source preservation.
Initial clarification questions.
Example

Raw input:

"I want something like Azure but smaller for startups."

OneSource extracts candidate information:

Product category: Cloud infrastructure.
Target users: Startups.
Proposed value: Simpler cloud experience.
Unknowns: Hosting model, economics, differentiation.

These are proposed interpretations, not confirmed facts.

Acceptance gate

A raw idea can be saved immediately and structured later without losing its original wording.

9. Subphase 3.7.5: AI Idea Exploration
   Objective

Help users understand and develop their initial idea.

Features
Problem exploration.
Target audience exploration.
Use-case discovery.
Constraint identification.
Product category analysis.
Adjacent opportunity discovery.
Alternative framing.
Clarification questions.
Example

User:

"Explore this idea deeply."

AI should:

Retrieve the idea.
Review existing evidence.
Identify uncertainties.
Generate useful investigation questions.
Propose possible directions.
Explain trade-offs.
Acceptance gate

AI exploration produces structured insights without changing the original idea or inventing evidence.

10. Subphase 3.7.6: AI Brainstorming Engine
    Objective

Generate meaningfully different solution directions.

Brainstorming methods
Divergent thinking.
SCAMPER.
First-principles analysis.
Jobs-to-be-done.
Constraint-driven ideation.
Analogy-based ideation.
Problem inversion.
Opportunity solution trees.
Features
Generate multiple concepts.
Generate unconventional alternatives.
Combine ideas.
Expand selected ideas.
Simplify concepts.
Explore different customer segments.
Explore alternative business models.
Diversity control

The system should avoid generating five concepts that are essentially the same idea with different names.

Acceptance gate

Generated concepts demonstrate meaningful differences in target user, solution mechanism, business model, or delivery approach.

11. Subphase 3.7.7: Concept Development Engine
    Objective

Turn promising ideas into structured product concepts.

Concept blueprint

Each concept should include:

Product name, optional.
Problem statement.
Target audience.
User scenario.
Proposed solution.
Core features.
Value proposition.
Differentiation hypothesis.
Business model possibilities.
Technical feasibility considerations.
Risks.
Assumptions.
Validation requirements.
Features
AI concept generation.
Manual editing.
Section regeneration.
Concept completeness checks.
Evidence linking.
Concept summaries.
Acceptance gate

A selected idea can become a coherent, editable concept blueprint.

12. Subphase 3.7.8: Idea Branching & Alternatives
    Objective

Allow users to explore different directions without losing the original concept.

Example

Original idea:

"Cloud platform for startups."

Branches:

Managed application hosting.
Developer-focused infrastructure.
AI workload hosting.
Small-business private cloud.
Features
Create branch.
Duplicate concept.
Modify independently.
Compare branches.
Merge selected changes.
Preserve original.
Record branch lineage.
Important distinction

Concept branches should use the platform's existing branching/versioning mechanisms where applicable.

Acceptance gate

Users can explore alternatives independently and selectively merge approved changes.

13. Subphase 3.7.9: AI Challenge Mode
    Objective

Help users identify weaknesses before investing heavily.

This should be one of Ideation Studio's signature capabilities.

Challenge dimensions
Problem validity.
Customer demand.
Existing alternatives.
Differentiation.
Technical feasibility.
Operational complexity.
Business viability.
Distribution.
Adoption barriers.
Regulatory constraints.
Hidden assumptions.
Example

User:

"Challenge my idea."

AI responds with:

Strongest objections.
Supporting evidence.
Alternative explanations.
Critical unknowns.
Possible failure scenarios.
Experiments to resolve uncertainty.
Modes

Constructive Critic: Identify weaknesses and improvements.

Adversarial Critic: Actively search for reasons the concept might fail.

Investor Perspective: Examine business viability.

Customer Perspective: Evaluate user value and adoption friction.

These are evaluation perspectives, not simulated evidence from real customers or investors.

Acceptance gate

Challenge Mode identifies meaningful weaknesses and does not simply agree with the user.

14. Subphase 3.7.10: Idea Comparison Engine
    Objective

Compare concepts using consistent criteria.

Comparison dimensions
Dimension Evaluation
Problem severity How painful is the problem?
Target market Who experiences it?
Differentiation How distinct is the solution?
Feasibility Can it realistically be built?
Complexity What makes delivery difficult?
Adoption Why would users switch?
Monetization What might customers pay for?
Evidence What supports the concept?
Risk What could invalidate it?
Features
Side-by-side comparison.
Custom criteria.
Weighted evaluation.
Evidence references.
Trade-off explanations.
Scenario comparison.
Comparison export.
Important rule

Scores must not imply objective certainty.

Display assumptions, evidence quality, and sensitivity to scoring weights.

Acceptance gate

Users can compare concepts consistently and understand why their rankings differ.

15. Subphase 3.7.11: Opportunity & Prioritization
    Objective

Identify which concepts deserve further investigation.

Frameworks
RICE.
ICE.
Impact-effort.
Value versus complexity.
Desirability-feasibility-viability.
Custom weighted scoring.
Features
Opportunity scoring.
Evidence-aware prioritization.
Risk-adjusted comparisons.
Priority explanations.
Confidence indicators.
Ranking sensitivity analysis.
Example

If Concept A ranks highest only because of an unsupported market-size assumption, OneSource should highlight that dependency.

Acceptance gate

Prioritization results are reproducible from recorded inputs and clearly identify estimated values.

16. Subphase 3.7.12: Hypothesis & Assumption Engine
    Objective

Convert uncertainty into explicit, testable statements.

Assumption categories
Customer.
Problem.
Solution.
Market.
Pricing.
Technical.
Operational.
Distribution.
Hypothesis structure
Hypothesis
Evidence
Test Method
Success Criteria
Failure Criteria
Status
Owner

Example

Assumption:

"Small teams will pay for a simplified cloud platform."

Hypothesis:

"At least 3 of 10 interviewed target customers will express willingness to participate in a paid pilot."

This is an illustrative test threshold, not proof of market demand.

Acceptance gate

Critical assumptions can be converted into measurable validation experiments.

17. Subphase 3.7.13: Concept Validation Planner
    Objective

Generate practical plans for validating ideas.

Experiment types
Customer interviews.
Landing-page tests.
Prototype usability tests.
Concierge MVP.
Wizard-of-Oz tests.
Pricing interviews.
Technical proof of concept.
Smoke tests.
Pilot programs.
Features
Experiment generation.
Test objective.
Target participants.
Required resources.
Success criteria.
Failure criteria.
Timeline.
Results recording.
Learning summaries.
Validation workflow
Assumption
↓
Hypothesis
↓
Experiment
↓
Evidence
↓
Learning
↓
Concept Revision

Acceptance gate

Users can create and track a validation plan that links results back to the original assumptions.

18. Subphase 3.7.14: AI Canvas Integration
    Objective

Support visual ideation using the existing Canvas Studio.

Visualizations
Mind maps.
Opportunity solution trees.
Concept maps.
Problem-solution maps.
Assumption maps.
Impact-effort matrices.
Customer journey sketches.
Idea relationship graphs.
Workflows

Idea → Canvas

Generate a visual concept map.

Canvas → Idea

Convert selected visual elements into structured concepts.

Concept Comparison → Canvas

Visualize alternatives and trade-offs.

Acceptance gate

Ideas and canvas elements remain linked, editable, and version-aware.

19. Subphase 3.7.15: Research & Product Brain Integration
    Objective

Ground ideation in existing product knowledge.

Integration

Use:

Research Agent.
Evidence Repository.
Product Brain.
Knowledge Retrieval.
Decision Memory.
Relationship Engine.
Features
Attach research to concepts.
Retrieve competitor information.
Find existing related ideas.
Identify contradictory evidence.
Detect duplicate concepts.
Track evidence freshness.
Preserve source lineage.
Important behavior

AI-generated ideas are proposals.

Research findings are evidence.

Approved product decisions are canonical state.

The system must preserve these distinctions.

Acceptance gate

Concepts reference real evidence without automatically converting hypotheses into established facts.

20. Subphase 3.7.16: Idea-to-Artifact Conversion
    Objective

Turn selected concepts into actionable product work.

Supported conversions
Source Output
Idea Product brief
Concept PRD draft
Concept Feature candidates
Concept Requirement candidates
Concept Opportunity map
Concept Roadmap candidates
Hypothesis Experiment plan
Concept comparison Decision proposal
Concept blueprint Stakeholder summary
Example

User:

"Convert Concept B into an MVP product plan."

OneSource:

Retrieves the selected concept.
Retrieves supporting research.
Identifies proposed MVP scope.
Generates a product brief.
Creates candidate requirements.
Produces roadmap candidates.
Links artifacts to the concept.
Requests review.
Acceptance gate

Generated artifacts preserve their originating concept, assumptions, and evidence references.

21. Subphase 3.7.17: Idea Evolution & Decision History
    Objective

Preserve how ideas change over time.

Features
Idea revision history.
Concept versioning.
Branch lineage.
Comparison snapshots.
Evaluation history.
Decision records.
Rejected alternative history.
Concept restoration.
Evolution timeline.
Example

User asks:

"Why did we move from a general cloud platform to AI workload hosting?"

OneSource retrieves the recorded concept revisions, comparisons, and decisions.

Acceptance gate

Users can reconstruct an idea's evolution without relying on AI-generated guesses.

22. Subphase 3.7.18: Collaboration & Review
    Objective

Enable teams to develop and evaluate ideas together.

Features
Shared idea boards.
Comments.
Mentions.
Concept reviews.
Voting.
Review assignments.
Decision approvals.
Team comparison sessions.
Activity history.
Important rule

Voting popularity should not automatically determine product priority.

Votes are one input alongside evidence, strategy, and constraints.

Acceptance gate

Multiple authorized users can review concepts and record decisions without overwriting each other's work.

23. Subphase 3.7.19: Security, Reliability & UX
    Objective

Make the Ideation Studio dependable and polished.

Security
Workspace isolation.
Project authorization.
Agent permission enforcement.
Safe content rendering.
Secure artifact creation.
Audit logging.
Reliability
Autosave.
Optimistic concurrency.
Agent cancellation.
Version conflict handling.
Failed generation recovery.
Idempotent conversion operations.
UX
Quick idea capture.
Keyboard-first interactions.
Drag-and-drop concept cards.
Comparison views.
AI progress indicators.
Empty states.
Accessible controls.
Responsive layouts.
Proposed performance targets
Operation Initial target
Idea creation p95 < 500 ms
Concept retrieval p95 < 300 ms
Branch creation p95 < 500 ms
Comparison loading p95 < 1 second
Local board interactions Under 100 ms
Concept conversion persistence p95 < 2 seconds after AI generation
Acceptance gate

Core ideation workflows operate reliably and respect authorization boundaries.

24. Subphase 3.7.20: End-to-End Validation
    Objective

Validate the complete ideation lifecycle.

Test scenario: Mini Cloud Platform

Step 1: Capture

User enters:

"I want to build a simplified cloud platform for small startups."

Expected:

Raw idea saved.
Original wording preserved.
Initial unknowns identified.

Step 2: Explore

Ask AI to investigate possible interpretations.

Expected:

Target segments.
Product directions.
Constraints.
Open questions.

Step 3: Brainstorm

Generate four distinct concepts.

Expected:

Meaningfully different directions.
Clear value propositions.
Explicit assumptions.

Step 4: Branch

Create independent branches for two concepts.

Expected:

Separate histories.
Original preserved.

Step 5: Research

Retrieve relevant market and technical evidence.

Expected:

Source references.
Unsupported claims identified.

Step 6: Challenge

Run adversarial critique.

Expected:

Weaknesses identified.
Alternative explanations.
Validation recommendations.

Step 7: Compare

Evaluate concepts using shared criteria.

Expected:

Transparent inputs.
Explainable trade-offs.
No fabricated certainty.

Step 8: Validate

Generate experiments for the leading concept.

Expected:

Testable hypotheses.
Success criteria.
Failure criteria.

Step 9: Visualize

Create an opportunity solution tree.

Expected:

Editable canvas.
Linked concept entities.

Step 10: Convert

Generate a product brief and candidate requirements.

Expected:

Draft artifacts.
Correct source lineage.
Human review.

Step 11: Review

Approve a concept direction.

Expected:

Decision recorded.
Alternatives preserved.
Product Brain updated.

Step 12: Restore

Inspect an earlier concept version.

Expected:

Historical state available.
No loss of current work. 25. Quality Evaluation

Create a controlled evaluation dataset with:

20 raw product ideas.
60 generated concept alternatives.
20 assumption sets.
20 intentionally weak concepts.
10 contradictory evidence scenarios.

These are proposed test fixtures.

Evaluation criteria
Dimension Validation
Concept diversity Alternatives differ meaningfully
Problem clarity Concepts identify a concrete problem
Evidence integrity No fabricated citations
Assumption visibility Critical assumptions identified
Critique quality Known weaknesses detected
Comparison consistency Same inputs produce reproducible calculations
Traceability Concepts link to source ideas
Conversion correctness Generated artifacts preserve lineage
Security No unauthorized project access

Human review is necessary for subjective dimensions such as novelty and usefulness.

26. Recommended Execution Order
    Wave Subphases Outcome
    A 3.7.1–3.7.4 Architecture, entities, workspace, capture
    B 3.7.5–3.7.7 Exploration, brainstorming, concept development
    C 3.7.8–3.7.11 Branching, critique, comparison, prioritization
    D 3.7.12–3.7.13 Assumptions and validation
    E 3.7.14–3.7.16 Canvas, research, Product Brain, conversion
    F 3.7.17–3.7.18 History and collaboration
    G 3.7.19–3.7.20 Hardening and final validation

Every wave must leave the existing OneSource application functional.

27. Stage 3.7 Definition of Done
    Ideation foundation
    Idea entities implemented.
    Raw idea capture.
    Concept management.
    Idea branching.
    Revision history.
    AI capabilities
    Idea exploration.
    Brainstorming.
    Concept development.
    Challenge Mode.
    Comparison.
    Prioritization.
    Validation
    Assumption tracking.
    Hypothesis generation.
    Experiment planning.
    Learning capture.
    Integration
    AI Canvas.
    Research Agent.
    Product Brain.
    Document Studio.
    Artifact conversion.
    Decision history.
    Quality
    Security tests.
    Integration tests.
    E2E tests.
    Performance measurements.
    Existing feature regression tests.
    Documentation.
28. What We'll Defer

To keep the feature focused:

Fully autonomous product launches.
Automatic customer recruitment.
Unapproved external outreach.
Automated purchases.
AI-generated customer testimonials.
Unrestricted business decision-making.
Advanced portfolio-wide innovation management.

These can be considered later if they become necessary.

29. Integration With Future Features
    Future feature Ideation Studio contribution
    Requirements Management Convert concepts into requirements
    Roadmap Studio Convert priorities into roadmap candidates
    Task Management Generate validation and implementation tasks
    Decision Intelligence Preserve concept selection rationale
    Presentation Studio Generate concept pitches
    Product Analytics Track experiment results
    Product Impact Graph Trace ideas to execution and outcomes
30. Final Stage 3.7 Summary
    Item Decision
    Feature AI Ideation & Innovation Studio
    Subphases 20
    Primary capability Idea exploration and development
    AI Existing Agent Runtime
    Research Existing Research Agent
    Visuals Existing AI Canvas
    Knowledge Product Brain
    Signature capability Challenge Mode + Idea Branching
    Output Evidence-backed product concepts
    Next feature Stage 3.8, Requirements Management
    Immediate Next Task: 3.7.1, Ideation Architecture

We'll start with:

Domain boundaries.
Idea and concept schemas.
Branching model.
Evaluation contracts.
Agent tool interfaces.
Product Brain relationships.
Artifact conversion contracts.
Authorization.
Domain events.
Architecture tests.

Our completion goal: A user can start with an unstructured thought, explore multiple possibilities, challenge assumptions, compare alternatives, and turn a selected concept into connected product artifacts.

This is how OneSource becomes an environment for developing products, not merely documenting them.

Stage 3.7 is fully planned. Implementation and validation remain pending.

OneSource PM: Stage 3.5, AI Research Agent & Research Studio
Complete End-to-End Development Blueprint

Project: OneSource PM
Stage: 3, Feature-by-Feature Development
Feature: 3.5, AI Research Agent & Research Studio
Previous Feature: 3.4, Document Studio
Status: Planned, implementation pending
Next Feature: 3.6, AI Infinite Canvas & Diagram Studio

Bhuwan, this feature deserves particular attention because research is where many product decisions begin.

We aren't building a chatbot that searches Google and summarizes five links. We're building a research execution environment where AI agents can investigate markets, competitors, customers, technologies, and product opportunities, then turn verified findings into reusable product knowledge.

The defining experience should be:

Ask → Research → Verify → Analyze → Challenge → Produce → Connect → Monitor

The agent should be able to investigate almost any product category, but it must distinguish what it has actually researched from what it assumes.

1. Product Vision
   The core experience

Imagine opening OneSource and entering:

"Research the CRM market for small businesses in India. Identify underserved customer segments, analyze existing competitors, investigate pricing, and recommend three promising product opportunities."

OneSource should:

Understand the research objective.
Clarify or infer reasonable research boundaries.
Create a structured research plan.
Select relevant research tools.
Search multiple external sources.
Retrieve and analyze source material.
Compare competing evidence.
Identify findings and contradictions.
Evaluate potential market opportunities.
Challenge its own conclusions.
Produce a professional research report.
Generate supporting comparison tables and visualizations.
Save evidence and findings to the Product Brain.
Allow the user to continue investigating individual findings.
Revisit the research when important information changes.

Our signature capability: Research that remains connected to the product throughout its lifecycle.

2. Scope and Boundaries

We will build one integrated research platform with several specialized workflows.

Research capability What it investigates
Market Research Market structure, segments, demand, trends
Competitor Intelligence Competitors, positioning, features, pricing
Customer Research Interviews, feedback, pain points, behaviors
Product Discovery Problems, unmet needs, opportunities
Technical Research Technologies, APIs, architecture, feasibility
Business Research Business models, pricing, economics
Industry Research Regulations, standards, industry developments
Validation Research Hypotheses, assumptions, contradictory evidence
Explicit boundaries

The agent must not:

Invent market sizes, statistics, or customer quotations.
Present estimated figures as measured facts.
Treat search snippets as sufficient evidence for major conclusions.
Claim that absence of evidence proves a market gap.
Bypass website access controls or paywalls.
Automatically publish research findings as approved product decisions.
Perform purchases, outreach, or other external actions without explicit authorization.
Continue autonomous research indefinitely. 3. Complete Stage 3.5 Roadmap

I recommend 22 subphases, grouped into six implementation waves.

Subphase Name Deliverable
3.5.1 Research Architecture Research domain and service contracts
3.5.2 Research Workspace Native research interface
3.5.3 Research Projects & Sessions Persistent investigations
3.5.4 Research Planning Engine Structured investigation plans
3.5.5 External Research Connectors Search and source retrieval
3.5.6 Source Acquisition Pipeline Reliable source capture
3.5.7 Evidence Repository Traceable research evidence
3.5.8 Research Agent Runtime Autonomous investigation execution
3.5.9 Market Research Engine Market and industry analysis
3.5.10 Competitor Intelligence Engine Competitive analysis
3.5.11 Customer Research Engine Customer evidence synthesis
3.5.12 Product Opportunity Engine Opportunity identification
3.5.13 Technical Feasibility Research Technology evaluation
3.5.14 Research Verification Engine Claim and citation validation
3.5.15 Research Critic & Challenge Agent Adversarial review
3.5.16 Research Synthesis Engine Structured findings and reports
3.5.17 Product Brain Integration Persistent product knowledge
3.5.18 Research-to-Artifact Workflows Documents, requirements, diagrams
3.5.19 Continuous Research Monitoring Scheduled updates
3.5.20 Research UX & Human Controls Review and investigation tools
3.5.21 Security, Cost & Reliability Production safeguards
3.5.22 End-to-End Testing & Validation Verified complete feature

We will implement these one at a time, integrating each with the existing platform.

4. Subphase 3.5.1: Research Architecture
   Objective

Define the research system without duplicating the existing Agent Runtime, Product Brain, or Knowledge Engine.

Implementation units

3.5.1.1: Existing platform audit

Review:

Agent Runtime.
AI Context Engine.
Tool Registry.
Product Brain.
Knowledge Retrieval.
Artifact Engine.
Document Studio.
Event System.
Approval Engine.
Background Worker.

3.5.1.2: Define research services

interface ResearchService {
create(input: CreateResearchInput): Promise<ResearchSession>;

plan(sessionId: string): Promise<ResearchPlan>;

execute(
sessionId: string,
options: ExecutionOptions
): Promise<ResearchRun>;

getSources(sessionId: string): Promise<ResearchSource[]>;

getFindings(sessionId: string): Promise<ResearchFinding[]>;

generateReport(sessionId: string): Promise<ResearchReport>;

cancel(runId: string): Promise<void>;
}

Production contracts must include authenticated actor context, project authorization, and explicit execution limits.

3.5.1.3: Define ownership boundaries

Component Owner
Research plans and findings Research domain
Model execution Existing Agent Runtime
External tools Existing Tool Registry
Source indexing Knowledge Engine
Product entities Product Brain
Reports Document Studio
Approval Workflow Engine
Background execution BullMQ

3.5.1.4: Define research events

Examples:

research.session.created
research.plan.approved
research.run.started
research.source.captured
research.finding.created
research.run.completed
research.run.failed

Acceptance gate

The research domain integrates with existing platform services through typed contracts and has no duplicate agent orchestration system.

5. Subphase 3.5.2: Research Workspace
   Objective

Build a dedicated research experience inside the OneSource IDE.

Layout

Left panel: Research Navigator

Research projects.
Investigation sessions.
Saved sources.
Research collections.
Competitor profiles.
Previous reports.

Center: Research Workbench

Research question.
Investigation plan.
Live findings.
Evidence tables.
Comparison views.
Generated reports.

Right panel: Research Agent

Agent conversation.
Active investigation.
Tool activity.
Research progress.
Source references.
Follow-up questions.

Bottom panel: Execution Activity

Running jobs.
Completed searches.
Source extraction status.
Errors.
Usage and cost.
Features
Create investigation.
Resume investigation.
Open multiple research tabs.
Compare investigations.
Filter sources.
Inspect findings.
Export results.
Save findings to Product Brain.
Acceptance gate

Users can create, navigate, and resume investigations within the existing IDE.

6. Subphase 3.5.3: Research Projects & Sessions
   Objective

Persist research as structured work rather than isolated chat messages.

Core entities
Entity Purpose
ResearchSession Investigation container
ResearchQuestion Specific question being investigated
ResearchPlan Approved investigation strategy
ResearchRun Execution instance
ResearchSource Retrieved or uploaded source
ResearchClaim Extracted factual statement
ResearchFinding Synthesized conclusion
ResearchEvidence Claim-to-source relationship
ResearchReport Generated research artifact
ResearchMonitor Scheduled investigation
Research session metadata

Include:

Workspace ID.
Project ID.
Research objective.
Geographic scope.
Industry scope.
Time scope.
Research type.
Status.
Owner.
Created and updated timestamps.
Lifecycle
DRAFT
PLANNED
APPROVED
RUNNING
PAUSED
COMPLETED
FAILED
CANCELLED

APIs
POST /api/v1/projects/:id/research
GET /api/v1/projects/:id/research
GET /api/v1/research/:id
PATCH /api/v1/research/:id

POST /api/v1/research/:id/plan
POST /api/v1/research/:id/runs
GET /api/v1/research/:id/sources
GET /api/v1/research/:id/findings

Acceptance gate

Research sessions survive application restarts, preserve their sources and findings, and remain isolated to authorized projects.

7. Subphase 3.5.4: Research Planning Engine
   Objective

Convert broad research requests into executable investigation plans.

Example

User:

"Research opportunities in the Indian CRM market."

The agent generates:

Step Investigation
1 Define CRM market segments
2 Identify relevant competitors
3 Investigate customer pain points
4 Compare pricing and positioning
5 Analyze underserved workflows
6 Evaluate opportunity hypotheses
7 Challenge findings
8 Generate final report
Features
Research objective decomposition.
Research question generation.
Source strategy.
Search query planning.
Dependency mapping.
Research budget estimation.
Time limits.
Coverage criteria.
Editable investigation plan.
Plan approval.
Plan schema
interface ResearchPlanStep {
id: string;
objective: string;
questions: string[];
sourceTypes: string[];
dependencies: string[];
expectedOutputs: string[];
completionCriteria: string[];
}

Acceptance gate

The agent produces a bounded, editable plan with clear questions, source requirements, and completion criteria.

8. Subphase 3.5.5: External Research Connectors
   Objective

Provide agents with reliable access to external information.

Connector categories
Connector Purpose
Web Search Discover relevant public sources
Web Fetch Retrieve source content
News Search Investigate recent developments
Official Websites Company and product information
Documentation Technical specifications and APIs
Research Repositories Academic and industry publications
User Uploads Internal research and proprietary material
Candidate providers
Brave Search API or another licensed search provider.
Tavily for agent-oriented search.
Firecrawl for permitted web extraction.
Exa for semantic web discovery.
Crossref for publication metadata.
Semantic Scholar for academic research.
Official company websites for primary product information.

Provider selection should depend on verified pricing, coverage, licensing, rate limits, and retrieval quality.

Connector interface
interface ResearchConnector {
search(query: SearchQuery): Promise<SearchResult[]>;

fetch(source: SourceReference): Promise<SourceContent>;

capabilities(): ConnectorCapabilities;
}

Not every provider supports both operations. The implementation should expose capabilities explicitly.

Requirements
Provider adapters.
Credential management.
Rate limiting.
Retry policies.
Source metadata.
Error normalization.
Request logging.
Connector health checks.
Acceptance gate

The research agent can discover and retrieve public sources through authorized connectors without exposing credentials.

9. Subphase 3.5.6: Source Acquisition Pipeline
   Objective

Capture reliable, reproducible source evidence.

Pipeline
Discover source.
Validate URL and access policy.
Fetch permitted content.
Record retrieval metadata.
Extract readable content.
Normalize text.
Calculate content hash.
Deduplicate.
Store source snapshot or permitted excerpt.
Index content.
Source metadata

Store:

Original URL.
Canonical URL.
Title.
Publisher.
Author, if available.
Publication date, if available.
Retrieval timestamp.
Content type.
Content hash.
Extraction status.
Source version.
Important safeguards
Respect applicable website access restrictions.
Do not bypass paywalls or authentication.
Validate redirects.
Block private-network and metadata-service destinations.
Limit download sizes.
Sanitize retrieved content.
Respect content retention and licensing restrictions.
Acceptance gate

Every captured source has traceable metadata, and failed extractions do not produce fabricated source content.

10. Subphase 3.5.7: Evidence Repository
    Objective

Separate raw source material from AI interpretations.

Evidence hierarchy

Source → Extracted Claim → Supporting Evidence → Research Finding

Example:

Source: Competitor pricing page.

Claim: "The competitor offers a free tier."

Evidence: Captured pricing section.

Finding: "A free entry tier appears common among the investigated competitors."

The finding must be supported by enough competitor observations to justify that broader statement.

Features
Source library.
Evidence excerpts.
Claim extraction.
Claim-to-source linking.
Duplicate claim detection.
Conflicting evidence.
Source comparison.
Evidence review.
Evidence history.
Claim states
Supported.
Partially supported.
Unverified.
Contradicted.
Outdated.
Acceptance gate

Users can inspect every important finding and navigate to the evidence used to produce it.

11. Subphase 3.5.8: Research Agent Runtime
    Objective

Enable controlled multi-step autonomous research.

Execution workflow
Research Request
↓
Research Plan
↓
User Approval
↓
Agent Execution
↓
Search / Fetch / Analyze
↓
Evidence Collection
↓
Coverage Evaluation
↓
Additional Investigation
↓
Verification
↓
Research Synthesis
↓
Human Review

Capabilities
Multi-step tool execution.
Parallel independent searches.
Adaptive query refinement.
Source deduplication.
Research checkpoints.
Pause and resume.
Cancellation.
Failure recovery.
Progress streaming.
Execution history.
Execution limits

Initial configurable defaults:

Limit Proposed starting value
Maximum research steps 30
Maximum fetched sources 50
Maximum execution time 15 minutes
Maximum concurrent fetches 5
Automatic query refinement rounds 3

These are initial safety limits, not optimized production values.

Critical requirement

The agent must have a termination condition.

It should stop when:

Coverage criteria are satisfied.
The approved budget is exhausted.
The maximum runtime is reached.
The user cancels.
Required tools are unavailable.
Acceptance gate

A research run completes or stops safely, preserving all successfully collected evidence and execution history.

12. Subphase 3.5.9: Market Research Engine
    Objective

Support structured market investigations.

Features
Market landscape mapping.
Industry segmentation.
Target market identification.
Geographic analysis.
Market trend analysis.
Market sizing.
TAM/SAM/SOM estimation.
Growth-driver analysis.
Adoption barriers.
Regulatory considerations.
Market opportunity analysis.
Market sizing rules

Distinguish:

Published market estimates.
Calculations based on cited inputs.
Scenario assumptions.
Unsupported estimates.
Example

For a hypothetical SaaS market:

SAM = Addressable organizations × Estimated annual spend

The report must show where each input came from.

Acceptance gate

Market reports clearly distinguish verified figures, calculations, and assumptions.

13. Subphase 3.5.10: Competitor Intelligence Engine
    Objective

Generate evidence-backed competitive analysis.

Features
Competitor discovery.
Direct and indirect competitor classification.
Product positioning.
Feature comparison.
Pricing comparison.
Target customer comparison.
Integration comparison.
Differentiation analysis.
Competitive strengths and weaknesses.
Product update monitoring.
Competitor profile

Each profile includes:

Company.
Product.
Website.
Target audience.
Key capabilities.
Pricing evidence.
Positioning.
Relevant integrations.
Source references.
Last verified date.
Critical distinction

Not found does not mean not supported.

If a competitor's website does not mention a capability, the system should mark it as unverified rather than absent.

Acceptance gate

Competitor comparisons preserve source dates and distinguish verified features from unknowns.

14. Subphase 3.5.11: Customer Research Engine
    Objective

Extract useful product insights from actual customer evidence.

Supported inputs
Interview transcripts.
Survey responses.
Customer feedback.
Support tickets.
Product reviews.
Community discussions.
Internal research notes.
Features
Interview summarization.
Pain-point extraction.
Jobs-to-be-done analysis.
Feedback clustering.
Theme identification.
Customer segment comparison.
Sentiment analysis.
Contradictory feedback detection.
Research gap identification.
Important rules
Preserve original quotations.
Never fabricate interview participants.
Distinguish customer statements from AI interpretation.
Do not generalize small samples to entire markets.
Respect consent and personal-data restrictions.
Acceptance gate

Extracted themes link to original feedback, and the system accurately reports the number of supporting observations.

15. Subphase 3.5.12: Product Opportunity Engine
    Objective

Turn research into candidate product opportunities.

Opportunity structure

Each opportunity includes:

Problem.
Target segment.
Supporting evidence.
Existing alternatives.
Potential solution direction.
Differentiation hypothesis.
Assumptions.
Risks.
Validation experiments.
Features
Opportunity discovery.
Problem-solution mapping.
Unmet-need analysis.
Opportunity comparison.
Evidence strength assessment.
Feasibility considerations.
Validation plan generation.
Opportunity ranking.
Prioritization

Support RICE, ICE, and custom frameworks.

AI may propose inputs, but inferred scores must be clearly identified.

Acceptance gate

Each recommended opportunity has evidence, assumptions, risks, and a concrete validation path.

16. Subphase 3.5.13: Technical Feasibility Research
    Objective

Allow OneSource to investigate technologies and implementation approaches.

Features
Technology comparison.
API research.
Architecture option analysis.
Framework evaluation.
Infrastructure research.
Integration feasibility.
Licensing considerations.
Performance evidence.
Security considerations.
Cost modeling.
Proof-of-concept recommendations.
Example

User:

"Compare PostgreSQL with a graph database for our product relationship engine."

The agent should:

Define workload assumptions.
Investigate relevant capabilities.
Compare operational complexity.
Evaluate query requirements.
Identify performance uncertainties.
Recommend benchmarks.
Produce a decision document.
Acceptance gate

Technical recommendations reference relevant documentation and explicitly identify assumptions requiring implementation tests.

17. Subphase 3.5.14: Research Verification Engine
    Objective

Prevent unsupported claims from entering research reports.

Verification pipeline
Extract factual claims.
Identify supporting citations.
Retrieve relevant source passages.
Check whether the passages support the claims.
Identify contradictions.
Check source dates.
Flag unsupported statements.
Produce verification findings.
Features
Citation existence checks.
Source-to-claim alignment.
Numerical claim verification.
Quotation verification.
Contradiction detection.
Source freshness checks.
Unsupported-claim warnings.
Verification outcomes
Status Meaning
Verified against source Source directly supports the claim
Partially supported Source supports only part of the claim
Conflicting evidence Sources disagree
Unsupported Evidence is insufficient
Requires human review Automated verification is inconclusive
Acceptance gate

Seeded fabricated citations, incorrect quotations, and unsupported numerical claims are detected in the verification test suite.

18. Subphase 3.5.15: Research Critic & Challenge Agent
    Objective

Introduce adversarial review of research conclusions.

This is one of my strongest recommendations.

Responsibilities

The critic agent should:

Challenge unsupported assumptions.
Search for contradictory evidence.
Identify alternative explanations.
Question weak market-gap claims.
Detect selection bias.
Identify missing competitors.
Challenge opportunity rankings.
Evaluate whether conclusions exceed the evidence.
Example

Research agent concludes:

"Small businesses need another CRM."

Critic agent responds:

"The available evidence shows dissatisfaction with existing tools, but it does not establish willingness to adopt or pay for a new CRM."

It then recommends specific validation experiments.

Implementation

The critic should use the same evidence repository but perform an independent evaluation.

It must not simply approve the original agent's conclusions.

Acceptance gate

The critic identifies seeded weaknesses and produces evidence-based challenges rather than generic objections.

19. Subphase 3.5.16: Research Synthesis Engine
    Objective

Convert investigations into structured, useful outputs.

Output formats
Research brief.
Full market report.
Competitor comparison.
Customer insight report.
Opportunity assessment.
Technical evaluation.
Executive summary.
Product discovery report.
Report structure

A comprehensive report should include:

Research objective.
Scope.
Methodology.
Sources.
Key findings.
Supporting evidence.
Contradictory findings.
Opportunities.
Risks.
Limitations.
Recommendations.
Next validation steps.
Integration

Generate reports through Stage 3.4 Document Studio.

Reports should remain editable and linked to their evidence.

Acceptance gate

A completed investigation produces a structured document with valid citations and clearly stated limitations.

20. Subphase 3.5.17: Product Brain Integration
    Objective

Convert approved research into reusable product intelligence.

Integration workflow
Research Sources
↓
Extracted Claims
↓
Research Findings
↓
Human Review
↓
Product Brain Entities
↓
Product Decisions and Artifacts

Features
Save research sources.
Save approved insights.
Create opportunity entities.
Link findings to requirements.
Link findings to decisions.
Update knowledge indexes.
Preserve research provenance.
Detect duplicate knowledge.
Track superseded findings.
Critical rule

Research findings should not automatically become approved product decisions.

Acceptance gate

An approved finding appears in the Product Brain with correct source relationships and provenance.

21. Subphase 3.5.18: Research-to-Artifact Workflows
    Objective

Turn research into actionable product work.

Supported workflows
Research output Generated artifact
Market findings Market research document
Competitor analysis Comparison matrix
Customer insights Opportunity map
Product opportunities Product brief
Technical investigation Architecture decision proposal
Validated problems Candidate requirements
Research conclusions Executive presentation outline
Opportunity priorities Roadmap candidates
Example

User:

"Take the top three researched opportunities and create product briefs for each."

The agent:

Retrieves approved findings.
Generates three draft briefs.
Links supporting evidence.
Identifies missing assumptions.
Opens the briefs in Document Studio.
Acceptance gate

Generated artifacts preserve their research lineage and remain editable.

22. Subphase 3.5.19: Continuous Research Monitoring
    Objective

Keep selected research topics updated over time.

Features
Scheduled research runs.
Competitor monitoring.
Pricing change detection.
Product release monitoring.
Industry news monitoring.
Source freshness checks.
Research update summaries.
Change notifications.
Monitoring history.
Monitoring model

Each monitor defines:

Topic.
Scope.
Sources.
Frequency.
Budget.
Change conditions.
Notification preferences.
Important safeguards
Monitoring must be explicitly enabled.
Users can pause or disable it.
Every run has a bounded budget.
Detected changes require verification.
No automatic product strategy changes.
Acceptance gate

A monitor detects a seeded source change, records the evidence, and generates a reviewable update without modifying approved product decisions.

23. Subphase 3.5.20: Research UX & Human Controls
    Objective

Make complex research understandable and controllable.

Features

Research Plan Editor

Edit investigation questions.
Add or remove steps.
Adjust scope.
Set research budget.

Live Research Timeline

Current step.
Sources discovered.
Sources analyzed.
Findings generated.
Errors encountered.

Evidence Inspector

Open original sources.
Inspect quotations.
Compare claims.
View source metadata.

Research Comparison

Compare findings across sessions.
Compare competitors.
Compare opportunity hypotheses.

Human Controls

Pause.
Resume.
Cancel.
Approve findings.
Reject findings.
Request deeper investigation.
High-end addition: Research Branches

Users can explore alternative research hypotheses independently.

Example:

Branch A: CRM for small retailers.
Branch B: CRM for service businesses.
Branch C: CRM for healthcare clinics.

Each branch can produce separate findings before the user compares them.

Acceptance gate

Users can understand what the agent is doing, inspect its evidence, and control its execution.

24. Subphase 3.5.21: Security, Cost & Reliability
    Objective

Make autonomous research safe and operationally sustainable.

Security
Workspace authorization.
Tool permissions.
SSRF protection.
Safe URL handling.
Prompt injection defenses.
Secret isolation.
Source access restrictions.
Sensitive-data redaction.
Audit logging.
Cost controls
Per-run budgets.
Token limits.
Connector usage limits.
Source count limits.
Concurrent run limits.
Usage reporting.
Budget exhaustion handling.
Reliability
Durable research runs.
Checkpoint recovery.
Idempotent source ingestion.
Retry policies.
Connector fallback.
Cancellation.
Failed-job inspection.
Partial-result preservation.
Proposed performance targets
Operation Initial target
Research plan generation Under 15 seconds, provider-dependent
Research run creation p95 < 500 ms
Source metadata retrieval p95 < 300 ms
Source deduplication p95 < 500 ms for a 50-source set
Research cancellation acknowledgment Under 1 second
Report artifact creation p95 < 2 seconds after content generation
Unauthorized source access Zero successful cases

Research completion time depends on external sources, provider latency, and the approved investigation scope.

Acceptance gate

Research runs respect configured budgets, recover from failures, and never bypass project or tool permissions.

25. Subphase 3.5.22: End-to-End Testing & Validation
    Objective

Validate the complete research experience.

Test scenario: Indian SMB CRM Market

Research request:

"Investigate CRM opportunities for small service businesses in India. Compare existing tools, identify customer problems, and recommend three product opportunities."

Test A: Research planning

Expected:

Clear research scope.
Structured questions.
Source strategy.
Bounded execution plan.
Test B: Source acquisition

Expected:

Sources retrieved.
Metadata captured.
Duplicates removed.
Retrieval failures recorded.
Test C: Competitor analysis

Expected:

Relevant competitors identified.
Feature comparisons sourced.
Pricing dated.
Unknown capabilities marked appropriately.
Test D: Customer evidence

Expected:

Real uploaded or publicly available feedback analyzed.
Original statements preserved.
Unsupported generalizations avoided.
Test E: Opportunity identification

Expected:

Three candidate opportunities.
Supporting evidence.
Assumptions.
Risks.
Validation experiments.
Test F: Research verification

Expected:

Citations checked.
Unsupported claims flagged.
Conflicting evidence identified.
Test G: Challenge agent

Expected:

Weak conclusions challenged.
Alternative explanations considered.
Additional research recommended where needed.
Test H: Document generation

Expected:

Professional research report.
Editable document.
Evidence references.
Clear limitations.
Test I: Product Brain integration

Expected:

Approved findings saved.
Source relationships preserved.
No unapproved decisions created.
Test J: Research monitoring

Expected:

A seeded competitor change detected.
Source difference recorded.
Review notification generated.
Test K: Security

Expected:

Unauthorized sources blocked.
Prompt injection attempts contained.
No cross-workspace data leakage.
Test L: Reliability

Expected:

Interrupted runs recover.
Duplicate operations are idempotent.
Partial results remain available. 26. Research Quality Evaluation

We need to evaluate research quality, not just whether the agent completes its workflow.

Create a golden dataset containing:

30 research questions.
50 known source documents.
100 factual claims.
20 intentionally unsupported claims.
10 contradictory evidence cases.
10 missing-information cases.

These are proposed test dataset sizes.

Evaluation metrics
Metric Initial target
Citation validity ≥ 98%
Claim-to-evidence correctness ≥ 95%
Unsupported claim detection ≥ 90% recall
Source metadata completeness ≥ 98%
Research run completion ≥ 95% on controlled scenarios
Cross-workspace leakage 0
Unauthorized tool execution 0
Duplicate source records 0 in idempotency tests
Additional human evaluation

Have reviewers assess:

Research relevance.
Source diversity.
Depth of analysis.
Accuracy.
Contradiction handling.
Practical usefulness.
Clarity of limitations.

A report that looks impressive but contains weak evidence must fail validation.

27. Recommended Execution Order

We should implement the feature in six waves.

Wave Subphases Outcome
A: Foundation 3.5.1–3.5.4 Research domain, workspace, sessions, planning
B: Research Infrastructure 3.5.5–3.5.8 Connectors, source capture, evidence, execution
C: Research Intelligence 3.5.9–3.5.13 Market, competitor, customer, opportunity, technical research
D: Trust & Synthesis 3.5.14–3.5.16 Verification, challenge, reports
E: Product Integration 3.5.17–3.5.20 Product Brain, artifacts, monitoring, UX
F: Hardening 3.5.21–3.5.22 Security, performance, E2E validation
Important execution adjustment

Although source verification appears in Wave D, citation preservation and source validation must exist from Wave B.

Similarly, security, cost limits, and cancellation must be enforced from the first executable research agent.

We must not add those protections only after autonomous execution is working.

28. Stage 3.5 Definition of Done
    Research foundation
    Research domain implemented.
    Research sessions persistent.
    Research workspace integrated.
    Research planning functional.
    Research execution bounded.
    External research
    Search connector working.
    Source retrieval working.
    Source metadata preserved.
    Deduplication implemented.
    Extraction failures handled.
    Intelligence
    Market research workflows.
    Competitor analysis.
    Customer research synthesis.
    Opportunity analysis.
    Technical feasibility research.
    Claim verification.
    Research critique.
    Product integration
    Research reports generated.
    Document Studio integration.
    Product Brain integration.
    Evidence relationships.
    Research-to-artifact workflows.
    Research monitoring.
    Quality
    Security tests passing.
    Cost limits enforced.
    Cancellation functional.
    Recovery tests passing.
    Research quality evaluation completed.
    E2E workflow validated.
    Existing features unaffected.
    Documentation updated.
29. What We Will Defer

Even with a high-end research vision, some capabilities should remain outside Stage 3.5.

Automated customer outreach.
Unattended survey recruitment.
Purchases of paid research reports.
Bypassing paywalls.
Unrestricted browser automation.
Large-scale social-media scraping.
Fully autonomous product strategy approval.
Automatic external publication.
Unbounded continuous research.

These can be evaluated separately if the product genuinely needs them.

30. Integration With Future Features
    Feature Research Agent contribution
    AI Canvas Research-backed opportunity maps
    Ideation Studio Evidence-backed concept generation
    Requirements Studio Research-to-requirement traceability
    Strategy Studio Market and competitor intelligence
    Roadmap Studio Evidence for prioritization
    Decision Intelligence Research supporting product choices
    Presentation Studio Source-backed research decks
    Analytics Studio Research-to-outcome learning
    Product Impact Graph Connections between findings and decisions
31. Final Stage 3.5 Summary
    Item Decision
    Feature AI Research Agent & Research Studio
    Subphases 22
    Architecture Existing Agent Runtime + research domain
    External intelligence Search and retrieval connectors
    Evidence Source snapshots, claims, citations
    Research workflows Market, competitor, customer, product, technical
    Quality Verification + independent critique
    Execution Bounded, resumable agent runs
    Output Editable research artifacts
    Product integration Product Brain + Document Studio
    Monitoring Scheduled, permission-controlled
    Next feature Stage 3.6, AI Infinite Canvas
    Immediate Next Task: 3.5.1, Research Architecture

We'll begin by implementing:

Research domain boundaries.
Research session and run contracts.
Research planning schemas.
Connector interfaces.
Evidence and claim models.
Agent Runtime integration.
Execution budget contracts.
Research event definitions.
Authorization requirements.
Architecture tests.
The most important design decision

The Research Agent must produce evidence-backed knowledge, not just polished answers.

Every major research conclusion should be traceable to its sources, challengeable by another agent, and reusable by future OneSource features.

That is what makes this a genuine product research environment.

Stage 3.5 is fully planned. Implementation and validation are pending.

OneSource PM: Stage 3.4, AI Document Studio
Complete End-to-End Feature Development Plan

Project: OneSource PM (AI-Native Product Development IDE)
Stage: 3, Feature-by-Feature Development
Feature: 3.4, AI Document Studio
Previous Feature: 3.3, Product Brain & Context Retrieval
Status: Ready for implementation
Next Feature: 3.5, AI Research Studio

Bhuwan, we're now building one of the most frequently used features of OneSource.

The Document Studio should not be another basic text editor with an AI button.

Our goal is to build a Cursor-like intelligent document environment where users and AI agents can create, edit, analyze, connect, and maintain professional product documents.

Everything must integrate with the Product Brain, Agent Runtime, Knowledge Engine, and existing IDE workspace.

1. What We're Building

Imagine opening OneSource and asking:

"Research our customer onboarding problems and create a complete PRD for improving onboarding."

OneSource should:

Understand the active product.
Retrieve relevant research and requirements.
Identify missing information.
Generate a structured PRD.
Open it in the Document Studio.
Link important claims to their sources.
Allow direct editing or AI-assisted editing.
Generate diagrams and tables where appropriate.
Detect conflicts with existing product decisions.
Track changes and document versions.
Allow the user to review AI-generated modifications.
Export the final document as PDF, DOCX, or Markdown.

The document becomes a persistent, editable workspace artifact.

It is not just an AI response copied into a text editor.

2. Core Product Experience

The Document Studio will support four ways of working.

Mode Purpose
Write Create and edit documents manually
AI Assist Improve, generate, and transform selected content
Agent Delegate multi-step document workflows
Review Inspect suggestions, evidence, changes, and approvals

These modes reuse the existing Stage 3.2 Ask, Plan, and Agent capabilities. They are document-specific interactions, not separate AI runtimes.

Signature experience: Living Documents

Suppose a PRD says:

"Social login will be included in the MVP."

Later, the approved product scope changes.

OneSource detects that the PRD references an outdated requirement.

It highlights the affected section and proposes:

"Social login has been removed from the approved MVP scope. Update this section?"

The user can review the suggested change before applying it.

This is how Document Studio becomes more valuable than a standalone document generator.

3. Recommended Technical Architecture

We'll extend the existing modular monolith.

Component Recommended technology Responsibility
Document editor Tiptap + ProseMirror Structured rich-text editing
Frontend Next.js + React Document Studio interface
Backend NestJS Document APIs and business logic
Database PostgreSQL + Prisma Metadata and revisions
Document format ProseMirror-compatible JSON Canonical editable content
Collaboration Yjs, later Real-time collaborative editing
AI Existing Agent Runtime Generation and editing
Context Product Brain Grounded document intelligence
Search Existing Knowledge Engine Document indexing
Jobs BullMQ Generation and export jobs
Export Dedicated document renderers PDF, DOCX, Markdown
Architectural decision

Use structured document JSON as the canonical editable format.

Do not use HTML or Markdown as the sole source of truth.

Why?

Structured content supports:

Rich formatting.
Tables.
Embedded diagrams.
AI editing at specific locations.
Document references.
Comments.
Version comparisons.
Future collaborative editing.

Markdown, HTML, PDF, and DOCX should be generated representations.

4. Complete Stage 3.4 Roadmap

We'll divide Document Studio into 20 subphases.

Subphase Name Primary deliverable
3.4.1 Document Studio Architecture Editor and document contracts
3.4.2 Document Domain & Data Model Persistent document entities
3.4.3 Rich-Text Editor Foundation Professional editing experience
3.4.4 Document Workspace Integration IDE tabs, explorer, navigation
3.4.5 Document Templates Reusable product document structures
3.4.6 AI Document Generation Full-document generation
3.4.7 Inline AI Editing Selection-based AI modifications
3.4.8 AI Agent Document Operations Multi-step document workflows
3.4.9 Product Brain Integration Context-aware documents
3.4.10 Evidence & Citation System Source-backed claims
3.4.11 Embedded Product Artifacts Diagrams, tables, linked entities
3.4.12 Document Versioning & History Revisions and restoration
3.4.13 AI Diff & Review System Safe AI change approval
3.4.14 Living Documents Engine Change-aware documents
3.4.15 Document Quality Intelligence Critique and validation
3.4.16 Comments & Review Workflows Team feedback and approvals
3.4.17 Document Export & Import PDF, DOCX, Markdown
3.4.18 Advanced Editing Experience High-end editor UX
3.4.19 Security, Performance & Reliability Production hardening
3.4.20 End-to-End Integration & Validation Verified complete feature

5. Subphase 3.4.1: Document Studio Architecture
   Objective

Design a reusable document architecture that integrates with all existing OneSource systems.

Implementation units

3.4.1.1: Audit existing components

Review:

Stage 2 Artifact Engine.
Stage 2 versioning.
Stage 3.1 Editor Registry.
Stage 3.2 Agent Runtime.
Stage 3.3 Product Brain.
Existing approval workflows.

3.4.1.2: Define document boundaries

Separate:

Document metadata.
Structured document content.
Embedded references.
Comments.
Suggestions.
Versions.
Export jobs.

3.4.1.3: Define document services

interface DocumentService {
create(input: CreateDocumentInput): Promise<Document>;

get(id: string): Promise<Document>;

update(
id: string,
input: UpdateDocumentInput
): Promise<Document>;

getVersions(id: string): Promise<DocumentVersion[]>;

restore(
id: string,
version: number
): Promise<Document>;

export(
id: string,
format: ExportFormat
): Promise<ExportJob>;
}

The production implementation must receive authorization context and enforce workspace permissions.

3.4.1.4: Define editor extension contracts

Future features should be able to register custom document blocks.

3.4.1.5: Define integration contracts

Document Studio must use existing services rather than creating duplicate artifact, AI, or approval engines.

Deliverables
Document architecture.
Service interfaces.
Editor extension architecture.
Data flow specification.
Architecture decision records.
Acceptance gate

The document architecture supports persistent content, revisions, AI operations, and future extensions without duplicating Stage 2 infrastructure.

6. Subphase 3.4.2: Document Domain & Data Model
   Objective

Create the document-specific domain model.

3.4.2.1 Document metadata

Each document should contain:

Document ID.
Workspace ID.
Project ID.
Artifact ID.
Title.
Document type.
Status.
Current revision.
Creator.
Last editor.
Created timestamp.
Updated timestamp.
3.4.2.2 Document types

Support:

PRD
PRODUCT_BRIEF
FEATURE_SPEC
TECHNICAL_SPEC
RESEARCH_REPORT
COMPETITOR_ANALYSIS
PRODUCT_STRATEGY
BUSINESS_CASE
USER_STORIES
RELEASE_PLAN
MEETING_NOTES
EXECUTIVE_SUMMARY
CUSTOM
3.4.2.3 Document status
DRAFT
IN_REVIEW
APPROVED
PUBLISHED
ARCHIVED
3.4.2.4 Content schema

Use ProseMirror-compatible JSON.

Support:

Paragraphs.
Headings.
Lists.
Tables.
Images.
Code blocks.
Callouts.
References.
Embedded artifacts.
3.4.2.5 Stable block identifiers

Each meaningful content block should have a stable identifier.

This is important for:

AI editing.
Comments.
Citations.
Change tracking.
Impact analysis.
3.4.2.6 Database integration

Extend the existing Artifact Engine rather than creating an independent document version store.

Acceptance gate

Documents can be created, persisted, retrieved, and associated with the correct workspace and project.

7. Subphase 3.4.3: Rich-Text Editor Foundation
   Objective

Build a professional, responsive document editor.

Features

Basic editing

Headings.
Paragraphs.
Bold, italic, underline.
Bullet lists.
Numbered lists.
Checklists.
Links.
Blockquotes.
Horizontal rules.

Advanced formatting

Tables.
Code blocks.
Callouts.
Images.
Nested lists.
Text alignment.
Document outline.
Table of contents.

Editor interactions

Keyboard shortcuts.
Undo/redo.
Drag-and-drop blocks.
Slash menu.
Bubble toolbar.
Context menus.
Autosave.
Unsaved-change indicators.
Editor architecture
DocumentEditor
├── EditorToolbar
├── EditorContent
├── BlockMenu
├── SelectionToolbar
├── DocumentOutline
├── ReferenceRenderer
├── SaveStatus
└── EditorStatus
Important behavior

Autosave must use revision-aware updates.

If another operation modifies the document, OneSource must detect the version conflict instead of silently overwriting changes.

Acceptance gate

Users can create and edit rich-text documents, reload the page, and recover their saved content without data loss.

8. Subphase 3.4.4: IDE Workspace Integration
   Objective

Make Document Studio a native part of the Cursor-like IDE.

Features
Open documents in editor tabs.
Create documents from the explorer.
Rename documents.
Duplicate documents.
Archive documents.
Pin documents.
Search documents.
Open recent documents.
Split-editor support.
Document breadcrumbs.
Integration

Register Document Studio with:

Stage 3.1 Editor Registry.
Command Palette.
Project Explorer.
Global Search.
Workspace Session Manager.
Commands
document.create
document.open
document.rename
document.duplicate
document.save
document.export
document.showHistory
document.askAI
Acceptance gate

Users can open, edit, save, and navigate documents without leaving the OneSource IDE.

9. Subphase 3.4.5: Document Templates
   Objective

Provide professional product-management document structures.

Initial templates
Template Core sections
PRD Problem, users, goals, scope, requirements, success
Product Brief Opportunity, audience, solution, value
Feature Spec Behavior, requirements, edge cases
Research Report Questions, methodology, findings, evidence
Competitor Analysis Competitors, positioning, capabilities, gaps
Product Strategy Vision, audience, differentiation, goals
Technical Handoff Requirements, constraints, acceptance criteria
Release Plan Scope, milestones, dependencies, risks
Meeting Notes Discussion, decisions, actions
Business Case Opportunity, costs, benefits, risks
Features
Template picker.
Template preview.
Custom templates.
Template variables.
AI-assisted template completion.
Workspace templates.
Template versioning.
Acceptance gate

A user can create a valid document from a template and customize it without losing structure.

10. Subphase 3.4.6: AI Document Generation
    Objective

Generate complete product documents using AI and existing product context.

Example

User:

"Create a complete PRD for our onboarding improvement initiative."

Generation workflow
Identify document type.
Retrieve product context.
Retrieve supporting research.
Load the selected template.
Identify missing information.
Generate structured content.
Validate document schema.
Attach source references.
Save as a draft artifact.
Open in Document Studio.
Features
Generate from prompt.
Generate from template.
Generate from research.
Generate from selected artifacts.
Generate individual sections.
Regenerate sections.
Generate multiple document alternatives.
Preview before saving.
AI reliability
No invented metrics.
No fabricated customer quotations.
No invented approval dates.
Missing information marked explicitly.
Generated claims linked to evidence where available.
Acceptance gate

AI generates a structurally valid, editable PRD with accurate source references and clearly identified assumptions.

11. Subphase 3.4.7: Inline AI Editing
    Objective

Bring Cursor-like AI editing directly into documents.

Features

Select any text and ask AI to:

Rewrite.
Expand.
Shorten.
Clarify.
Critique.
Summarize.
Translate.
Add examples.
Generate acceptance criteria.
Identify assumptions.
Improve technical precision.
Rewrite for a specific audience.
Example

Selected text:

"Users should be able to log in quickly."

User asks:

"Make this requirement testable."

AI proposes:

"Users must be able to complete the login flow using a supported authentication method."

The user can then add a measurable performance criterion if appropriate.

Implementation

Use selection anchors based on stable block IDs and document revisions.

AI returns structured edit operations, not unrestricted HTML.

Review controls
Accept.
Reject.
Regenerate.
Edit suggestion.
View difference.
Acceptance gate

An AI edit modifies only the selected content after approval and preserves surrounding formatting.

12. Subphase 3.4.8: AI Agent Document Operations
    Objective

Allow agents to perform multi-step document workflows.

Agent tools
document.create_draft
document.read
document.search
document.generate_section
document.propose_edit
document.insert_block
document.add_reference
document.validate
document.request_review
document.export
Example workflow

User:

"Analyze our research and create a complete feature specification."

Agent:

Retrieves research.
Identifies relevant requirements.
Generates the specification.
Adds acceptance criteria.
Links supporting evidence.
Identifies missing decisions.
Runs quality checks.
Saves the draft.
Presents the result.
Safety
Draft creation can be automatic.
Approved-document modifications require approval.
Every tool call is logged.
Agent actions respect project permissions.
Tool execution has bounded limits.
Acceptance gate

An agent completes a document workflow without bypassing the existing approval and artifact systems.

13. Subphase 3.4.9: Product Brain Integration
    Objective
    Make documents context-aware and connected to product knowledge.

Features
Link requirements.
Link decisions.
Link research sources.
Link product goals.
Link roadmap items.
Link tasks.
Retrieve related context.
Detect missing references.
Navigate connected entities.
Example
A PRD requirement references:

REQ-014: Support passwordless authentication

Clicking the reference opens the canonical requirement.

Context-aware AI
When editing the PRD, AI can retrieve:

Relevant customer feedback.
Existing decisions.
Related requirements.
Product constraints.
Acceptance gate
Document references resolve to the correct Product Brain entities, and AI uses authorized project context.

14. Subphase 3.4.10: Evidence & Citation System
    Objective
    Make document claims traceable.

Features
Inline citations.
Source reference cards.
Evidence sidebar.
Citation previews.
Source navigation.
Unsupported-claim warnings.
Citation validity checks.
Source version awareness.
Citation model
Each citation should reference:

Source ID.
Source version.
Source location.
Relevant excerpt.
Referencing document block.
Verification status.
Example
Document statement:

"Three interviewed customers reported difficulty finding the restart button."

The citation should link to the actual interview excerpts.

If the evidence does not support the count, OneSource must flag the statement.

Acceptance gate
Users can inspect the source supporting a claim and identify unsupported statements.

15. Subphase 3.4.11: Embedded Product Artifacts
    Objective
    Support rich product documents beyond plain text.

Supported blocks
Tables.
Images.
Diagrams.
Canvas previews.
Requirement cards.
Decision cards.
Roadmap previews.
Task summaries.
Metric cards.
Code snippets.
Callouts.
Integration model
Use references to canonical artifacts rather than copying their data into documents.

Example
A PRD embeds a user-flow diagram.

When the diagram changes, the document can display the updated version or indicate that the pinned version is outdated.

Features
Live references.
Pinned-version references.
Artifact previews.
Broken-reference detection.
Embed permissions.
Export fallbacks.
Acceptance gate
An embedded artifact remains connected to its source and handles updates, deletion, and permission changes correctly.

16. Subphase 3.4.12: Document Versioning & History
    Objective
    Provide reliable document history.

Features
Automatic revisions.
Named versions.
Revision timeline.
Version comparison.
Restore previous version.
Change attribution.
AI-generated change tracking.
Revision notes.
Important architecture
Use the Stage 2 Artifact Versioning Engine.

Do not maintain a second independent revision system.

Concurrency
Implement optimistic concurrency.

Every write includes the expected base revision.

If the revision has changed, OneSource must offer a safe conflict-resolution path.

Acceptance gate
Users can restore previous document content without deleting historical revisions.

17. Subphase 3.4.13: AI Diff & Review System
    Objective
    Let users inspect AI modifications before applying them.

Features
Inline diff.
Side-by-side comparison.
Added content highlighting.
Removed content highlighting.
Modified block highlighting.
Accept individual changes.
Reject individual changes.
Accept all compatible changes.
Review history.
Example
User:

"Update this PRD to reflect our revised MVP scope."

OneSource identifies affected sections and proposes modifications.

The user reviews each change.

Critical rule
An AI-generated change must reference the document revision against which it was created.

If the document changes before approval, the proposal must be revalidated or regenerated.

Acceptance gate
AI changes can be reviewed and applied without overwriting unrelated edits.

18. Subphase 3.4.14: Living Documents Engine
    Objective
    Keep documents aligned with evolving product information.

This is the signature feature of Document Studio.

Features
Detect changed referenced entities.
Identify affected document blocks.
Determine whether references are stale.
Generate proposed corrections.
Show impact notifications.
Preview changes.
Request approval.
Apply approved changes.
Record document revisions.
Update reference metadata.
Example
An approved requirement changes:

"Support Google and Microsoft login."

New requirement:

"Support Microsoft login only."

OneSource detects the PRD section referencing Google login.

It proposes an update and explains which approved requirement triggered it.

Important distinction
Not every related change should trigger automatic rewriting.

Use:

Deterministic reference checks.
Dependency analysis.
Semantic impact suggestions.
Human review.
Acceptance gate
A changed requirement triggers a relevant document review suggestion, while unrelated sections remain untouched.

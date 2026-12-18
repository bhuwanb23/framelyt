# Stage 3.5.2 — Research Workspace (Implementation Plan)

Status: Implemented against §"Subphase 3.5.2" of `docs/plans/stage_3.5.md`
(subphase 3.5.2). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The workspace fits the existing IDE without a new shell: the
Feature navigation already has a "Research" section, the editor area renders
section tabs, and the session manager already restores arbitrary tab kinds.
Two honest scoping decisions against the blueprint:

- The Research Navigator is the left column of the Research workspace (not
  a replacement for the IDE Project Explorer), so the rest of the IDE keeps
  working. Collections, competitor profiles, and previous reports show as
  planned notes until 3.5.16/3.5.19 produce them.
- The research features are wired to real persisted data (3.5.3), so the
  workspace is live now. The autonomous research agent panel and AI
  planning engine are honestly marked as 3.5.8 and 3.5.4.

## 2. Requirements

Layout: left Research Navigator, center Research Workbench, right Research
Agent, bottom Execution Activity. Features: create investigation, resume
investigation, open multiple research tabs, compare investigations, filter
sources, inspect findings, export results, save findings to Product Brain.
Acceptance gate: users can create, navigate, and resume investigations
inside the existing IDE.

## 3. Implemented (Dec 18, 2026)

- `apps/web/src/components/ide/research/research-workspace.tsx` (new):
  - **Research Navigator** (`aria-label="Research navigator"`): create
    form (title, question/objective, capability, geographic/industry/time
    scope, boundaries), session list with status chip and
    source/finding/run counts, single click selects in the section view,
    double-click or "Open in tab" opens a research tab.
  - **Research Workbench** (`aria-label="Research workbench"`): session
    header with status chip, "Open in tab", "Export results"; metadata
    (question, scopes, boundaries); action buttons (Generate/Regenerate
    plan, Approve plan, Queue run, Cancel investigation); investigation
    plan (version, summary, in/out of scope, missing information, steps
    with tools, output, completion condition); sources (add form with
    kind/url/title/publisher/excerpt/trust, filter text + trust filter,
    list with captured time + hash prefix); findings (add form with
    status, notes, evidence source checkboxes, list with status, evidence
    titles, "Save to Product Brain" → "Saved to Product Brain (DRAFT)").
  - **Research Agent** (`aria-label="Research agent"`): active
    investigation, progress counts against limits, plan tool list, and
    deterministic suggested follow-ups (from missing scopes and unverified
    findings). States plainly that autonomous execution arrives in 3.5.8.
    No fake chat replies and no invented tool activity.
  - **Execution Activity** (`aria-label="Execution activity"`): queued
    runs with status and limits, captured source/finding counts, error
    count, and "usage and cost: not measured yet (test provider only)".
  - **Compare investigations**: choose two sessions, load both bundles,
    side-by-side columns (status, type, plan steps, sources, findings,
    question, finding statements).
  - **Export results**: downloads the current session, plan, sources,
    findings, and runs as a JSON file (browser blob; no server export yet).
- `apps/web/src/lib/api/research.ts` (new): typed client for all 3.5.3
  endpoints.
- Multiple research tabs: `IdeTabKind` gains `"research"`
  (`features/ide/types/ide.ts`), session restore accepts the kind
  (`ide-context.tsx` keeps the `research:` prefix check), and
  `editor-area.tsx` renders `ResearchWorkspace` for a research tab
  (`research:<sessionId>`) and for the "Research" section tab. Existing
  artifact/entity/section tab behavior is unchanged.

## 4. Remaining limits

- Collections, competitor profiles, and saved report lists are named
  placeholders until their owning subphases.
- Export is a client JSON download; server-side report/Document Studio
  generation arrives in 3.5.16/3.5.18.
- Research Agent panel has no conversation or execution until 3.5.8.
- Compare is side-by-side summary only; deeper evidence comparison arrives
  with 3.5.7/3.5.12.
- Usage and cost are not measured (test provider only).

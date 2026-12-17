# Stage 3.2.15 — Advanced Chat UX (Implementation Plan)

Status: Implemented against the plan in §2. Tracker:
`docs/07-development-plan/03-progress-tracker.md` (3.2.15 row).

## 1. Verdict on the written plan

- **Sound**: every bullet maps to existing 3.2.7–3.2.13 machinery
  (selection context, workspace-op services, run events, approval cards).
  No new server surface was needed except composing payloads against the
  existing member+ artifact/entity endpoints.
- **Correction to "Analyze"**: the composer previously had
  Explain/Improve/Analyze selection buttons. The plan's set is
  Explain/Improve/Critique/Rewrite — Critique replaces Analyze (same
  shape: attach selection + prefill), Rewrite added.

## 2. Requirements (from the plan)

Selected-text actions (Explain, Improve, Critique, Rewrite, Convert to
requirement, Create task candidates) with conversions creating
proposals/drafts only; deterministic artifact-aware suggestions;
activity cards (current step, active tool, completed steps, generated
artifacts, pending approvals) from the 3.2.9 event stream; in-panel
artifact preview retaining open-in-editor; save-to-workspace actions on
assistant messages (document draft, insight, requirement, decision log),
permission-checked and source-linked; keyboard flow (Ctrl/Cmd+L focus,
Ctrl/Cmd+Enter submit, Esc close/cancel, @ / menus) without overriding
editor/browser shortcuts; keyboard-only Ask→Plan→approve→Agent E2E plus
axe with no critical panel violations. Gate: move between conversation,
artifacts, and execution without unnecessary navigation.

## 3. Implemented

### 3.1 Selected-text actions (`chat-composer.tsx`)

- Text actions (Explain/Improve/Critique/Rewrite): attach the selection
  as structured context and prefill the composer verb — the user still
  presses Send.
- Conversion actions call the workspace-actions client directly and land
  as **DRAFTs**: "Convert to requirement" creates one DRAFT REQUIREMENT
  from the selection; "Create task candidates" splits the selection
  line-by-line (≤10, like the 3.2.10 tool) into DRAFT TASK entities —
  deterministic, no invented tasks. Outcome note shown inline; focus
  returns to the composer afterwards.

### 3.2 Save-to-workspace (`message-bubble.tsx` + `lib/api/workspace-actions.ts`)

Assistant text messages get four actions — Document draft, Product
insight, Requirement, Decision log. Each composes the strict per-type
payload (DOCUMENT artifact DRAFT with a source line appended; INSIGHT
`evidenceSummary`; REQUIREMENT `statement`; DECISION
`question/choice/rationale/decisionStatus: PROPOSED`) and attaches a
source reference to entities (`Framelyt chat: Assistant message … in
conversation …`, excerpt, UNVERIFIED). Permission is server-side:
member+ endpoints refuse viewers with 403, surfaced inline. Successful
document saves offer an in-panel Preview.

### 3.3 Deterministic suggestions (`assistant-panel.tsx`)

Pure rules, no model call: pending approvals → scroll to the approvals
section; open DRAFT artifact → "Critique the open draft"; zero SOURCE
entities → find-evidence prompt; zero REQUIREMENT entities → draft-one
prompt; last answer uncertainty=high → ask-what's-missing prompt.

### 3.4 Activity cards (`run-result.tsx`)

Derived from persisted run events/result: current step + active tool
(last TOOL_CALL while the run is active), completed steps (ok
TOOL_RESULT count, fallback to result steps), generated artifacts
(step outputs carrying id/title/status) each with Preview and Open in
editor, and pending-approval count. The approval card also gained a
Preview action for the affected artifact. Preview lives in the panel
(`artifact-preview.tsx`, GET artifact, type/status/version header);
open-in-editor remains one click away.

### 3.5 Keyboard flow

- Composer: Ctrl/Cmd+Enter submits (menu open or not); Enter behaviour
  unchanged.
- Panel (scoped to focus inside the panel, so editor/browser shortcuts
  elsewhere are untouched): Ctrl/Cmd+L focuses the composer; Escape
  closes the artifact preview first, otherwise cancels an in-flight
  generation — open @// menus keep their own Escape handling.
- Two pre-existing axe violations found by panel-scoped axe and fixed:
  invalid `<p>` child inside plan-card `<dl>` → valid `<dd>` grouping;
  history open-button `aria-label` mismatched its visible text → name
  now comes from content.

## 4. Tests

- **API** "Subphase 3.2.15": member creates document/insight/
  requirement/decision/task DRAFTs with the exact UI payloads + source
  link (201s, DRAFT status); viewer gets 403 on artifact create, entity
  create, and source attach; draft count unchanged afterwards.
- **E2E** `advanced-chat-ux.spec.ts`: suggestion chip prefills the
  composer; Ctrl+L focus + Ctrl+Enter Ask send; save-as-document →
  preview → Escape closes; programmatic selection → Convert to
  requirement → note + API-verified DRAFT requirement; `/plan` slash
  menu by keyboard → approve → run → ACTIVITY/completed-steps/pending
  approvals visible; axe over the panel reports no critical/serious.
- Regression: chat-interface, accessibility, and plan-mode E2E re-run
  (plan-mode's `getByText("Approved")` needed `exact: true` — the 3.2.12
  memory copy now contains "Approved" too). Web/API lint clean (web
  baseline 9 warnings preserved).

## 5. Remaining limits (honest)

- Task candidates are line-split deterministic proposals; no AI
  decomposition of prose into tasks (that stays with Agent-mode tools).
- Suggestions are rule-based only (no learned ranking); they cover
  approvals, draft critique, missing sources/requirements, and thin
  answers.
- Preview is read-only plain text (same rendering as the approval diff);
  rich document rendering remains the editor's job.
- Save actions are visible to viewers too; the server refuses with 403
  and the panel shows the refusal (no role-aware hiding — the panel does
  not currently track the user's project role).

# 170 — Graph Proposal Approval & Apply (Stage 3.12.16)

Follows doc 169. Spec source: `docs/plans/stage_3.12.md` section 21.

## Backend (`GraphProposalsService` lifecycle)

- `submitProposal`: DRAFT → PENDING, proposer only (403 otherwise, 409 on wrong status).
- `approveProposal`: owner/admin only (mirrors the private `ApprovalsService.assertApprover`), proposer ≠ approver (403), PENDING only, and a **stale-base gate**: live `ProductEntity.version` for every id in `baseVersionsJson` must equal the snapshot, else 409 listing drifted ids and no writes. Optional `opIndexes` body (`graphProposalDecisionSchema`) records the approved subset in `applyReportJson`.
- `rejectProposal`: owner/admin + proposer ≠ approver, PENDING → REJECTED.
- `cancelProposal`: proposer only, DRAFT/PENDING → CANCELLED.
- `applyProposal`: owner/admin, from APPROVED (or retry from PARTIALLY_APPLIED). Sets APPLYING, then executes each approved op **exclusively through the owning domain services** — `ProductBrainService.updateEntity` (with live version + reason), `archiveEntity`, `RelationshipsService.createRelationship` (UNVERIFIED), `removeRelationship` (NotFound counts as ok-skipped). Those services write the `ChangesService.record` audit trail internally; the graph adds no mutation engine. Per-op results `{index, type, ok, skipped?, error?}` persist in `applyReportJson` (exposed as `applyReport` on the DTO); unapproved ops are recorded skipped; already-ok ops are not re-run on retry. Final status APPLIED when every approved op succeeded, else PARTIALLY_APPLIED.
- Endpoints: `POST .../change-proposals/:proposalId/{submit,approve,reject,cancel,apply}` (200), approve validates its body with `ZodValidationPipe(graphProposalDecisionSchema)`.

## UI (Proposals mode)

New "Proposals" mode tab (`graph-mode-proposals`): proposal list (title/status/op+affected counts), detail with per-operation approve checkboxes (enabled only while PENDING), **Preview diff** (maps proposal ops to scenario ops — UPDATE→MODIFY_SCOPE, ARCHIVE→REMOVE_ENTITY, relationship ops 1:1 — and calls the 3.12.14 compare endpoint), Submit/Approve selected/Reject/Cancel/Apply (Retry on PARTIALLY_APPLIED) buttons gated by status, per-op apply results incl. failure messages, and a canonical `load()` refresh after apply.

## Verification

- Unit (`graph-contracts.test.ts`, 57 tests): decision-schema accepts `{}`/`{opIndexes}` and rejects negatives/unknown keys; apply-report schema carries ok/skipped/error results. Green.
- API `Subphase 3.12.16` (`main.test.ts`): member proposes (title+unlink) → submit PENDING → member self-approve 403 → owner approve `{opIndexes:[0,1]}` APPROVED with `decidedBy` → owner apply APPLIED, both results ok; DB title/version updated, relationship deleted, `ChangeRecord` written by the domain service under the applier; canonical GET graph shows the new title. Stale base (version bumped via Prisma between submit and approve) → 409 and proposal stays PENDING. Partial failure (anchor archived via Prisma after approval) → PARTIALLY_APPLIED with UPDATE failed + unlink ok. Reject and cancel paths verified; outsider apply blocked (403/404). Green.
- E2E (`impact-graph.spec.ts` tail): Proposals mode lists the 3.12.15 proposal → preview diff summary visible → submit → PENDING → self-approve surfaces the error (proposer ≠ approver) → canvas still 4 nodes. Green at the Wave E gate run.

# 169 — Graph Change Proposals (Stage 3.12.15)

Follows doc 168. Spec source: `docs/plans/stage_3.12.md` section 20.

## Why a dedicated proposal record (documented deviation)

The plan assumed Stage 3.11's `ChangesService` could host graph proposals. Audit proved otherwise: `ChangesService` is only an audit-log writer/reader (`record` + list methods, used internally by domain services), and the real proposal engine (`StagedChangesService.proposeEdit` → `ApprovalsService.createDraft/approve/applyApproved`) is artifact-content-centric (requires artifactId + full proposedContent; apply rewrites artifact content). It cannot host entity/relationship operations. Graph proposals therefore get their own thin record mirroring `ApprovalsService` semantics — member proposes, owner/admin approves, proposer ≠ approver, stale-base rejection — and application (3.12.16) executes exclusively through the owning domain services (`ProductBrainService`, `RelationshipsService`), which already write the `ChangesService.record` audit trail internally. The graph implements no mutation engine of its own.

One schema addition (documented deviation from "zero migrations"): `GraphChangeProposal` model (plain scalar FKs, no back-relations) applied via the repo's `prisma db push` workflow to both dev and test databases.

## Backend

- Shared DTOs (`packages/shared/src/graph/core.ts`): `graphProposalOpSchema` (UPDATE_ENTITY / ARCHIVE_ENTITY / ADD_RELATIONSHIP / REMOVE_RELATIONSHIP), `graphChangeProposalCreateSchema` (entityId + title/status/archive/unlink, refine requires at least one proposed change), `graphChangeProposalSchema` (status DRAFT…APPLIED/PARTIALLY_APPLIED/CANCELLED, ops, affected, baseVersions, proposedBy, decidedBy).
- `GraphProposalsService.createProposal`: `assertProjectAccess` + member role, archived-project rejection, depth-3 neighborhood + `computeImpact` for the affected list, incident-edge REMOVE_RELATIONSHIP ops when `unlink` is set, base-version snapshot from `ProductEntity.version`. Canonical data is never written at proposal time.
- Endpoints: `POST /projects/:id/graph/change-proposals` (201 DRAFT), `GET` list, `GET` one. All constructor params use explicit `@Inject` (matching `GraphQueryService`) — reflection metadata is unreliable under the test transform and silently left deps undefined (caught by the API journey).

## UI

Inspector "Prepare updates for related artifacts" section on the selected node: title input, status select, archive checkbox, **Prepare change proposal** button, and a result card (`graph-proposal-card`) showing proposal id/status/op+affected counts. Copy states plainly that review/approval happen in the proposal panel and nothing is applied yet — approval is never bypassed.

## Verification

- Unit (`graph-contracts.test.ts`, 55 tests): create-schema refine (empty body throws; each single change accepted), proposal DTO parse. Green.
- API `Subphase 3.12.15` (`main.test.ts`): POST `{title, unlink}` → 201 DRAFT with ops `[UPDATE_ENTITY, REMOVE_RELATIONSHIP]`, affected contains decision+goal, `baseVersions[req] === 1`; canonical title/version/relationship unchanged in DB; list + get-one return the proposal; empty body → 400; outsider POST/GET blocked (403/404). Green.
- E2E (`impact-graph.spec.ts` tail): select requirement node → prepare panel visible → fill title → run → proposal card shows DRAFT; canvas still 4 nodes. Green (Wave E gate run).

Environment note: API tests must run with `DATABASE_URL=file:./test.db` (resolved relative to the Prisma schema dir). The historical `file:../../packages/database/prisma/test.db` default resolves to a stray `packages/packages/...` database — anyone running the bare suite without the env var will create that junk DB; delete it if seen.

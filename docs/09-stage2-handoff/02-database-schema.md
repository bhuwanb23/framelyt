# Database Schema (SQLite, Prisma)

Source of truth: `packages/database/prisma/schema.prisma`. 19 models. SQLite has no JSON type and no enums, so JSON fields are text and code validates shapes with Zod. IDs are cuid. Times are UTC.

| Model            | Map                | Purpose                                                                                                                                                                            |
| ---------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User             | users              | Account. Relations: memberships, projects owned, entities, artifacts, runs, changes, approvals.                                                                                    |
| Session          | sessions           | Better Auth session. Token lookup by user.                                                                                                                                         |
| Account          | accounts           | Better Auth provider account.                                                                                                                                                      |
| Verification     | verifications      | Better Auth verification rows.                                                                                                                                                     |
| Workspace        | workspaces         | Tenant. `settingsJson` text (holds approval.selfApproval), `archivedAt` soft delete.                                                                                               |
| Membership       | memberships        | User + workspace + role (owner/admin/member/viewer). Unique user+workspace.                                                                                                        |
| Project          | projects           | Name, status DRAFT/ACTIVE/PAUSED/ARCHIVED, owner, archivedAt.                                                                                                                      |
| ProductEntity    | product_entities   | Brain row. type (13 values), title, status, version, payloadJson. Index project+type.                                                                                              |
| SourceReference  | source_references  | Evidence link entity->SOURCE. excerpt, verificationStatus, location. SUPPORTED needs excerpt (code rule).                                                                          |
| Artifact         | artifacts          | Metadata. currentVersion points at the live revision. Index project+type.                                                                                                          |
| ArtifactRevision | artifact_revisions | Immutable content per version. Unique artifact+version.                                                                                                                            |
| KnowledgeChunk   | knowledge_chunks   | Passage of TEXT/ARTIFACT/ENTITY source. Deterministic id, unique project+source+version+index.                                                                                     |
| AgentRun         | agent_runs         | Mode ASK/PLAN/AGENT, state, prompt, resultJson, cancel flag.                                                                                                                       |
| AgentEvent       | agent_events       | Step history per run. Unique run+seq.                                                                                                                                              |
| StagedChange     | staged_changes     | 2.7 proposal. artifactId, baseVersion, preview, proposedContent, state PENDING/APPLIED/REJECTED/CANCELLED.                                                                         |
| Relationship     | relationships      | Graph edge source->target between entities. Unique source+target+type. verificationStatus, explanation.                                                                            |
| OutboxEvent      | outbox_events      | Product event in outbox. state PENDING/DELIVERING/DELIVERED/FAILED, attempts, correlationId.                                                                                       |
| ConsumedEvent    | consumed_events    | Idempotency record. Unique consumer+eventId.                                                                                                                                       |
| ChangeRecord     | change_records     | One row per successful write (2.10). subject, versions from/to, fieldsJson, textDiffJson, actor, reason.                                                                           |
| ApprovalRequest  | approval_requests  | Workflow row (2.11). state, baseVersion, preview, proposedContent, requester, reviewer, note. stagedChangeId unique link to StagedChange (plain field, integrity in service code). |
| AuditEvent       | audit_events       | Append-only audit. action, entity, entityId, actorId, metadataJson text. No read route yet.                                                                                        |

Migrations (latest last): init, stage21 domain, stage22 brain, stage23 artifacts, stage24 knowledge, stage26 agent, stage27 staged, stage28 events, stage29 relationships, stage210 changes, stage211 approvals. Test DB is `test.db` in the same folder. Dev DB is `dev.db`. Both git-ignored.

Key integrity rules in code, not in SQLite:

- Version guards: updates use `updateMany` with `currentVersion = expected`, so a stale write touches zero rows and the service returns 409.
- Approval application repeats role and version checks before writing.
- Outbox emit runs inside the caller's transaction.

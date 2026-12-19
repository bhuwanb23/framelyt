import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@onesource/database";
import {
  assignBlockIds,
  collectReferences,
  documentEditOpSchema,
  parseProseMirrorDoc,
  validateBlockIds,
  type ApplyPartialRequestInput,
  type ApplyPartialResultDto,
  type DocumentEditAction,
  type DocumentEditOp,
  type DocumentEditOpResult,
  type ProseMirrorNode,
  type ReviseSuggestionRequestInput,
  type StagedChangeDto,
  type SuggestEditRequestInput,
  type SuggestEditResultDto,
} from "@onesource/shared";
import { ApprovalsService } from "../agent/approvals.service.js";
import { StagedChangesService } from "../agent/staged-changes.service.js";
import { AiGatewayService } from "../ai/ai.service.js";
import { ContextService } from "../context/context.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { DocumentsService } from "./documents.service.js";

const EDIT_MARKER = "DOCUMENT_EDIT_JSON_REQUEST";
const MAX_CONTENT_CHARS = 256_000;

// Explicit op shape (Ollama validation Phase 3): without it a real model
// cannot guess the ProseMirror node envelope and every proposal fails
// schema validation (0/3 in pre-fix API probes). Fake provider knew by marker.
const EDIT_SHAPE = [
  "Required JSON shape (exact field names):",
  '{"ops":[{"type":"replace_block","blockId":"<selected block id>","node":{"type":"paragraph","content":[{"type":"text","text":"Rewritten text."}]}}]}',
  'insert_after uses the same op shape. delete_block has no node: {"type":"delete_block","blockId":"<id>"}.',
  'node.type is "paragraph" or "heading" (heading also needs attrs {"level":1-3}); omit attrs for paragraphs. Use ONLY the selected block ids above. Return 1-3 ops.',
].join("\n");

// Internal model-output schema (unknown keys stripped).
const editOutputSchema = z.object({
  ops: z.array(documentEditOpSchema).min(1).max(20),
});

const ACTION_INSTRUCTIONS: Record<DocumentEditAction, string> = {
  REWRITE: "Rewrite the selected text more clearly, preserving meaning.",
  EXPAND: "Expand the selected text with useful detail.",
  SHORTEN: "Shorten the selected text without losing meaning.",
  CLARIFY: "Clarify ambiguous parts of the selected text.",
  CRITIQUE: "Critique the selected text and propose an improved version.",
  SUMMARIZE: "Summarize the selected text.",
  TRANSLATE: "Translate the selected text.",
  EXAMPLES: "Add a concrete example after the selected text (use insert_after).",
  ACCEPTANCE_CRITERIA: "Rewrite as testable acceptance criteria.",
  ASSUMPTIONS: "Identify assumptions and rewrite them explicitly.",
  TECHNICAL_PRECISION: "Improve technical precision of the selected text.",
  AUDIENCE: "Rewrite for the requested audience.",
};

function nodeText(node: ProseMirrorNode): string {
  if (node.type === "text") return node.text ?? "";
  return (node.content ?? []).map(nodeText).join(" ");
}

function collectBlockMap(doc: ProseMirrorNode): Map<string, ProseMirrorNode> {
  const map = new Map<string, ProseMirrorNode>();
  const walk = (node: ProseMirrorNode): void => {
    const id = node.attrs?.id;
    if (typeof id === "string" && id) map.set(id, node);
    for (const child of node.content ?? []) walk(child);
  };
  walk(doc);
  return map;
}

/**
 * Apply structured ops to a deep copy of the doc. replace_block keeps
 * the target block id (stable anchor); inserted nodes get fresh ids
 * from assignBlockIds afterwards.
 */
function applyEditOps(doc: ProseMirrorNode, ops: DocumentEditOp[]): ProseMirrorNode {
  const copy = JSON.parse(JSON.stringify(doc)) as ProseMirrorNode;
  const transform = (children: ProseMirrorNode[]): ProseMirrorNode[] => {
    const out: ProseMirrorNode[] = [];
    for (const child of children) {
      const id = typeof child.attrs?.id === "string" ? child.attrs.id : null;
      const matching = id ? ops.filter((op) => op.blockId === id) : [];
      let current: ProseMirrorNode | null = child;
      const inserts: ProseMirrorNode[] = [];
      for (const op of matching) {
        if (op.type === "delete_block") current = null;
        if (op.type === "replace_block" && current) {
          const node = JSON.parse(JSON.stringify(op.node)) as ProseMirrorNode;
          node.attrs = { ...(node.attrs ?? {}), id };
          current = node;
        }
        if (op.type === "insert_after") {
          inserts.push(JSON.parse(JSON.stringify(op.node)) as ProseMirrorNode);
        }
      }
      if (current) {
        if (current.content) current.content = transform(current.content);
        out.push(current);
      }
      out.push(...inserts);
    }
    return out;
  };
  copy.content = transform(copy.content ?? []);
  return copy;
}

/**
 * 3.4.7: inline AI editing. The model returns structured ops anchored
 * to stable block ids; ops are validated against the selection, the
 * assembled document is staged through StagedChanges (never written
 * directly), and approval applies it as one new revision.
 */
@Injectable()
export class DocumentEditService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(StagedChangesService) private readonly staged: StagedChangesService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ContextService) private readonly context: ContextService,
    @Inject(ApprovalsService) private readonly approvals: ApprovalsService,
  ) {}

  private async assertMember(userId: string, projectId: string): Promise<void> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "suggest document edits");
  }

  private async audit(
    userId: string,
    projectId: string,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: { workspaceId: true },
      });
      await prisma.auditEvent.create({
        data: {
          actorId: userId,
          action,
          entity: "project",
          entityId: projectId,
          workspaceId: project?.workspaceId,
          metadata: JSON.stringify(metadata),
        },
      });
    } catch {
      // Best-effort audit.
    }
  }

  private parseDoc(content: string): ProseMirrorNode {
    const doc = parseProseMirrorDoc(content);
    if (!doc) throw new BadRequestException("Stored document content is not valid.");
    return doc;
  }

  private validateOps(
    ops: DocumentEditOp[],
    doc: ProseMirrorNode,
    allowedBlockIds: Set<string>,
  ): void {
    const existing = collectBlockMap(doc);
    for (const op of ops) {
      if (!existing.has(op.blockId)) {
        throw new BadRequestException(`Edit targets unknown block "${op.blockId}".`);
      }
      if (!allowedBlockIds.has(op.blockId)) {
        throw new BadRequestException("AI edit attempted to change content outside the selection.");
      }
    }
  }

  private assembleProposed(doc: ProseMirrorNode, ops: DocumentEditOp[]): string {
    const proposed = assignBlockIds(applyEditOps(doc, ops), randomUUID);
    const issues = validateBlockIds(proposed);
    if (issues.length > 0) {
      throw new BadRequestException(`Proposed edit is invalid: ${issues.join(" ")}`);
    }
    const content = JSON.stringify(proposed);
    if (content.length > MAX_CONTENT_CHARS) {
      throw new BadRequestException("Proposed document exceeds the maximum content size.");
    }
    return content;
  }

  private toResult(
    stagedChangeId: string,
    baseRevision: number,
    ops: DocumentEditOp[],
    doc: ProseMirrorNode,
  ): SuggestEditResultDto {
    const blocks = collectBlockMap(doc);
    const results: DocumentEditOpResult[] = ops.map((op) => {
      const before = blocks.get(op.blockId);
      const beforeText = before ? nodeText(before).trim() : "";
      const afterText = op.type === "delete_block" ? "" : nodeText(op.node).trim();
      return {
        type: op.type,
        blockId: op.blockId,
        ...(op.type !== "delete_block" ? { node: op.node } : {}),
        beforeText,
        afterText,
      };
    });
    return { stagedChangeId, baseRevision, ops: results };
  }

  async suggestEdit(
    userId: string,
    artifactId: string,
    input: SuggestEditRequestInput,
  ): Promise<SuggestEditResultDto> {
    const doc = await this.documents.getDocument(userId, artifactId);
    await this.assertMember(userId, doc.projectId);
    if (doc.currentRevision !== input.baseRevision) {
      throw new ConflictException(
        "Document changed since you loaded it (stale base revision). Reload and try again.",
      );
    }
    const parsed = this.parseDoc(doc.content);
    const blocks = collectBlockMap(parsed);
    for (const blockId of input.blockIds) {
      if (!blocks.has(blockId)) {
        throw new BadRequestException(`Selected block "${blockId}" was not found.`);
      }
    }

    const selectedText = input.blockIds
      .map((blockId) => nodeText(blocks.get(blockId) as ProseMirrorNode).trim())
      .join("\n");

    // 3.4.9: ground the edit in the document's referenced Product Brain
    // entities (best-effort — context failure never blocks an edit).
    const referencedIds = [
      ...new Set(
        collectReferences(parsed)
          .map((r) => r.entityId)
          .filter(Boolean),
      ),
    ].slice(0, 20);
    let referencedContext = "";
    if (referencedIds.length > 0) {
      try {
        const ctx = await this.context.buildContext(userId, doc.projectId, {
          prompt: selectedText,
          selectedEntityIds: referencedIds,
          tokenBudget: 3000,
        });
        referencedContext = ctx.userPrompt;
      } catch {
        referencedContext = "";
      }
    }

    const instruction = [
      ACTION_INSTRUCTIONS[input.action],
      input.instruction ? `Additional instruction: ${input.instruction}` : "",
      "Return structured ops (replace_block / insert_after / delete_block) only.",
      EDIT_SHAPE,
      `Selected block ids: ${input.blockIds.join(", ")}`,
      `Selected text:\n${selectedText}`,
      referencedContext ? `Referenced context:\n${referencedContext}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const messages: Array<{ role: "system" | "user"; content: string }> = [
      {
        role: "system",
        content:
          "You propose structured document edits as JSON ops anchored to block ids. Never invent block ids.",
      },
      { role: "user", content: `${instruction}\n${EDIT_MARKER}` },
    ];
    // Ollama validation Phase 3: one bounded repair round — schema slips and
    // anchor violations (unknown/outside-selection ids) feed back verbatim.
    let ops: DocumentEditOp[] | null = null;
    let proposedContent = "";
    let lastError = "AI returned an invalid edit proposal. Nothing was staged.";
    for (let attempt = 0; attempt < 2 && ops === null; attempt++) {
      const result = await this.ai.generateStructured({ messages });
      const parsedOutput = editOutputSchema.safeParse(result.data);
      if (!parsedOutput.success) {
        const issues = parsedOutput.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; ")
          .slice(0, 800);
        console.warn(`[doc-edit] schema mismatch (attempt ${attempt + 1}/2): ${issues}`);
        messages.push({
          role: "user",
          content: `Your previous JSON failed validation (${issues}). Return corrected JSON only, exactly the required ops shape, using only the selected block ids. No prose.`,
        });
        continue;
      }
      try {
        this.validateOps(parsedOutput.data.ops, parsed, new Set(input.blockIds));
        proposedContent = this.assembleProposed(parsed, parsedOutput.data.ops);
        ops = parsedOutput.data.ops;
      } catch (error) {
        lastError = error instanceof Error ? error.message : lastError;
        console.warn(`[doc-edit] anchoring failed (attempt ${attempt + 1}/2): ${lastError}`);
        messages.push({
          role: "user",
          content: `Your previous ops were rejected: ${lastError} Return corrected JSON only, targeting ONLY the selected block ids listed above. No prose.`,
        });
      }
    }
    if (ops === null) {
      throw new BadRequestException(lastError);
    }

    const staged = await this.staged.proposeEdit({
      userId,
      projectId: doc.projectId,
      artifactId,
      baseVersion: doc.currentRevision,
      proposedContent,
      ops,
    });
    await this.audit(userId, doc.projectId, "document.suggest_edit", {
      artifactId,
      stagedChangeId: staged.id,
      action: input.action,
      opCount: ops.length,
    });
    return this.toResult(staged.id, doc.currentRevision, ops, parsed);
  }

  // 3.4.8: agent tool helpers. Everything stages — tools never write
  // document content directly, whatever the document status.

  async proposeInsert(
    userId: string,
    artifactId: string,
    input: { afterBlockId: string; node: ProseMirrorNode; baseRevision: number },
  ): Promise<SuggestEditResultDto> {
    const doc = await this.documents.getDocument(userId, artifactId);
    await this.assertMember(userId, doc.projectId);
    if (doc.status === "ARCHIVED") {
      throw new BadRequestException("Archived documents cannot be edited.");
    }
    if (doc.currentRevision !== input.baseRevision) {
      throw new ConflictException("Document changed since you loaded it (stale base revision).");
    }
    const parsed = this.parseDoc(doc.content);
    const ops: DocumentEditOp[] = [
      { type: "insert_after", blockId: input.afterBlockId, node: input.node },
    ];
    this.validateOps(ops, parsed, new Set([input.afterBlockId]));
    const proposedContent = this.assembleProposed(parsed, ops);
    const staged = await this.staged.proposeEdit({
      userId,
      projectId: doc.projectId,
      artifactId,
      baseVersion: doc.currentRevision,
      proposedContent,
      ops,
    });
    await this.audit(userId, doc.projectId, "document.propose_insert", {
      artifactId,
      stagedChangeId: staged.id,
    });
    return this.toResult(staged.id, doc.currentRevision, ops, parsed);
  }

  async proposeAddReference(
    userId: string,
    artifactId: string,
    input: {
      label: string;
      sourceId?: string;
      afterBlockId?: string;
      baseRevision: number;
    },
  ): Promise<SuggestEditResultDto> {
    const doc = await this.documents.getDocument(userId, artifactId);
    const parsed = this.parseDoc(doc.content);
    const blocks = collectBlockMap(parsed);
    const afterBlockId = input.afterBlockId ?? [...blocks.keys()].at(-1);
    if (!afterBlockId) {
      throw new BadRequestException("Document has no blocks to attach a reference to.");
    }
    return this.proposeInsert(userId, artifactId, {
      afterBlockId,
      baseRevision: input.baseRevision,
      node: {
        type: "reference",
        attrs: { label: input.label, ...(input.sourceId ? { sourceId: input.sourceId } : {}) },
        content: [],
      },
    });
  }

  /** Structural quality check for document.validate (read-only). */
  async validateDocument(
    userId: string,
    artifactId: string,
  ): Promise<{
    valid: boolean;
    issues: string[];
    blockCount: number;
    revision: number;
    status: string;
  }> {
    const doc = await this.documents.getDocument(userId, artifactId);
    const issues: string[] = [];
    const parsed = parseProseMirrorDoc(doc.content);
    if (!parsed) {
      return {
        valid: false,
        issues: ["Stored content is not valid ProseMirror JSON."],
        blockCount: 0,
        revision: doc.currentRevision,
        status: doc.status,
      };
    }
    issues.push(...validateBlockIds(parsed));
    const walk = (node: ProseMirrorNode): void => {
      if (node.type === "reference") {
        const label = node.attrs?.label;
        if (typeof label !== "string" || !label.trim()) {
          issues.push("A reference block is missing its label.");
        }
      }
      for (const child of node.content ?? []) walk(child);
    };
    walk(parsed);
    return {
      valid: issues.length === 0,
      issues,
      blockCount: collectBlockMap(parsed).size,
      revision: doc.currentRevision,
      status: doc.status,
    };
  }

  /** Edit-suggestion flow: replace a pending suggestion with edited ops. */
  async reviseSuggestion(
    userId: string,
    artifactId: string,
    input: ReviseSuggestionRequestInput,
  ): Promise<SuggestEditResultDto> {
    const existing = await this.staged.getChange(userId, input.stagedChangeId);
    if (existing.artifactId !== artifactId) {
      throw new ConflictException("Staged change does not belong to this document.");
    }
    if (existing.state !== "PENDING") {
      throw new ConflictException("Only a pending suggestion can be edited.");
    }
    const doc = await this.documents.getDocument(userId, artifactId);
    await this.assertMember(userId, doc.projectId);
    if (doc.currentRevision !== existing.baseVersion) {
      throw new ConflictException(
        "Document changed since the suggestion was made. Reload and try again.",
      );
    }
    const parsed = this.parseDoc(doc.content);
    this.validateOps(input.ops, parsed, new Set(input.ops.map((op) => op.blockId)));
    const proposedContent = this.assembleProposed(parsed, input.ops);
    // Supersede: requester withdraws the old suggestion, then re-stages.
    await this.staged.cancel(userId, input.stagedChangeId);
    const staged = await this.staged.proposeEdit({
      userId,
      projectId: doc.projectId,
      artifactId,
      baseVersion: doc.currentRevision,
      proposedContent,
      ops: input.ops,
    });
    await this.audit(userId, doc.projectId, "document.suggest_edit_revised", {
      artifactId,
      stagedChangeId: staged.id,
      replaces: input.stagedChangeId,
    });
    return this.toResult(staged.id, doc.currentRevision, input.ops, parsed);
  }

  /** 3.4.13: per-document staged-change review history. */
  async listReviewHistory(userId: string, artifactId: string): Promise<StagedChangeDto[]> {
    await this.documents.getDocument(userId, artifactId);
    return this.staged.listForArtifact(userId, artifactId);
  }

  /**
   * 3.4.13: accept individual changes from a staged suggestion. Only the
   * chosen ops are applied to the current content; the rest are dropped
   * with the staged change marked APPLIED (notes record what landed).
   * Guards: approver role (+ self-approval setting), staged change must
   * belong to this document and still be PENDING, and the expected base
   * must equal both the staged base and the current revision (409 stale
   * — the critical rule: a proposal only applies against the revision
   * it was created from).
   */
  async applyPartial(
    userId: string,
    artifactId: string,
    input: ApplyPartialRequestInput,
  ): Promise<ApplyPartialResultDto> {
    const doc = await this.documents.getDocument(userId, artifactId);
    await this.assertMember(userId, doc.projectId);
    if (doc.status === "ARCHIVED") {
      throw new BadRequestException("Archived documents cannot be edited.");
    }

    const row = await prisma.stagedChange.findUnique({
      where: { id: input.stagedChangeId },
    });
    if (!row || row.artifactId !== artifactId) {
      throw new ConflictException("Staged change does not belong to this document.");
    }
    if (row.state !== "PENDING") {
      throw new ConflictException("Only a pending suggestion can be partially applied.");
    }
    if (!row.opsJson) {
      throw new BadRequestException(
        "This suggestion did not record its ops. Regenerate it to accept individual changes.",
      );
    }
    if (input.expectedBaseVersion !== row.baseVersion || doc.currentRevision !== row.baseVersion) {
      throw new ConflictException(
        "Document changed since this suggestion was made. Reload and regenerate.",
      );
    }

    // Approver gate (owner/admin or workspace self-approval setting).
    await this.approvals.assertApproverForStaged(userId, row.id);

    let ops: DocumentEditOp[];
    try {
      const parsedOps: unknown = JSON.parse(row.opsJson);
      const result = z.array(documentEditOpSchema).safeParse(parsedOps);
      if (!result.success) throw new Error("invalid ops");
      ops = result.data;
    } catch {
      throw new BadRequestException("Stored suggestion ops are unreadable. Regenerate it.");
    }

    const indexes = [...new Set(input.opIndexes)].sort((a, b) => a - b);
    for (const index of indexes) {
      if (index < 0 || index >= ops.length) {
        throw new BadRequestException(`Op index ${index} is out of range.`);
      }
    }
    const chosen = indexes.map((index) => ops[index] as DocumentEditOp);

    const parsed = this.parseDoc(doc.content);
    this.validateOps(chosen, parsed, new Set(chosen.map((op) => op.blockId)));
    const content = this.assembleProposed(parsed, chosen);

    const note = `Partially applied staged change ${row.id} (ops ${indexes.join(", ")} of ${ops.length})`;
    const updated = await this.documents.updateDocument(userId, artifactId, {
      content,
      expectedVersion: input.expectedBaseVersion,
      reason: note,
    });
    await this.approvals.recordStagedApplied(userId, row.id, note);
    await this.audit(userId, doc.projectId, "document.suggest_edit_partially_applied", {
      artifactId,
      stagedChangeId: row.id,
      appliedOpIndexes: indexes,
      newRevision: updated.currentRevision,
    });
    return {
      stagedChangeId: row.id,
      appliedOpIndexes: indexes,
      newRevision: updated.currentRevision,
      state: "APPLIED",
    };
  }
}

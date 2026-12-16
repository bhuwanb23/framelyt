import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import { createArtifactSchema, parseJsonSafe, type ToolName } from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ArtifactsService } from "../artifacts/artifacts.service.js";
import { KnowledgeService } from "../knowledge/knowledge.service.js";
import { StagedChangesService } from "./staged-changes.service.js";

/**
 * Phase 2.6.3 + 2.7: typed tool registry with a permission map.
 * Every call checks identity, membership, project access, mode, permission,
 * and target resource before it runs. No tool holds APPROVE, PUBLISH, or
 * EXTERNAL_ACCESS. Draft edits are staged, never written directly.
 */

export const WRITE_TOOL_NAMES = new Set(["artifact.create_draft", "artifact.update_draft"]);

// 3.2.4: the Ask read-only allowlist. Ask executes no tools today; this list
// is the single stated contract for what Ask may ever read. Write tools are
// never in it, and ToolsService rejects them outside AGENT mode.
export const ASK_READ_TOOLS = [
  "workspace.read",
  "project.read",
  "product_entity.search",
  "product_entity.read",
  "artifact.read",
  "knowledge.search",
] as const;

export const TOOL_PERMISSIONS: Record<string, string[]> = {
  "workspace.read": ["READ"],
  "project.read": ["READ"],
  "product_entity.search": ["READ"],
  "product_entity.read": ["READ"],
  "artifact.read": ["READ"],
  "artifact.create_draft": ["CREATE_DRAFT"],
  "artifact.update_draft": ["EDIT_DRAFT", "PROPOSE_CHANGE"],
  "knowledge.search": ["READ"],
};

export const AGENT_FORBIDDEN_PERMISSIONS = new Set([
  "APPROVE_CHANGE",
  "PUBLISH",
  "EXTERNAL_ACCESS",
]);

export interface ToolContext {
  userId: string;
  projectId: string;
  workspaceId: string;
  mode: "ASK" | "PLAN" | "AGENT";
}

function asRecord(input: unknown): Record<string, unknown> {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    return input as Record<string, unknown>;
  }
  throw new BadRequestException("Tool input must be an object.");
}

@Injectable()
export class ToolsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ArtifactsService) private readonly artifacts: ArtifactsService,
    @Inject(KnowledgeService) private readonly knowledge: KnowledgeService,
    @Inject(StagedChangesService) private readonly staged: StagedChangesService,
  ) {}

  private assertModeAllows(ctx: ToolContext, tool: ToolName): void {
    if (WRITE_TOOL_NAMES.has(tool) && ctx.mode !== "AGENT") {
      throw new ForbiddenException(
        `Mode ${ctx.mode} is read-only. Tool ${tool} writes and is rejected.`,
      );
    }
  }

  private assertPermission(ctx: ToolContext, tool: ToolName): void {
    if (!ctx.userId) {
      throw new ForbiddenException("Agent runs need a signed-in user.");
    }
    const required = TOOL_PERMISSIONS[tool] ?? [];
    for (const permission of required) {
      if (AGENT_FORBIDDEN_PERMISSIONS.has(permission)) {
        throw new ForbiddenException(
          `Tool ${tool} needs ${permission}. Agents never hold approval or publish authority.`,
        );
      }
    }
    if (required.length === 0) {
      throw new ForbiddenException(`Tool ${tool} has no permission mapping. Access denied.`);
    }
  }

  async execute(ctx: ToolContext, tool: ToolName, rawInput: unknown): Promise<unknown> {
    this.assertPermission(ctx, tool);
    this.assertModeAllows(ctx, tool);
    await this.authz.assertProjectAccess(ctx.userId, ctx.projectId);
    const input = asRecord(rawInput);

    switch (tool) {
      case "workspace.read": {
        const role = await this.authz.assertWorkspaceAccess(ctx.userId, ctx.workspaceId);
        const workspace = await prisma.workspace.findUnique({
          where: { id: ctx.workspaceId },
        });
        if (!workspace) throw new NotFoundException("Workspace not found");
        return {
          id: workspace.id,
          name: workspace.name,
          role,
          archivedAt: workspace.archivedAt?.toISOString() ?? null,
        };
      }
      case "project.read": {
        const { project } = await this.authz.assertProjectAccess(ctx.userId, ctx.projectId);
        return {
          id: project.id,
          name: project.name,
          description: project.description,
          status: project.status,
          workspaceId: project.workspaceId,
        };
      }
      case "product_entity.search": {
        await this.authz.assertProjectAccess(ctx.userId, ctx.projectId);
        const type = typeof input.type === "string" ? input.type : undefined;
        const rows = await prisma.productEntity.findMany({
          where: {
            projectId: ctx.projectId,
            status: { not: "ARCHIVED" },
            ...(type ? { type } : {}),
          },
          orderBy: { updatedAt: "desc" },
          take: 20,
        });
        return rows.map((entity) => ({
          id: entity.id,
          type: entity.type,
          title: entity.title,
          status: entity.status,
          version: entity.version,
        }));
      }
      case "product_entity.read": {
        await this.authz.assertProjectAccess(ctx.userId, ctx.projectId);
        const entityId = input.entityId;
        if (typeof entityId !== "string" || !entityId) {
          throw new BadRequestException("product_entity.read needs entityId.");
        }
        const entity = await prisma.productEntity.findUnique({ where: { id: entityId } });
        if (!entity || entity.projectId !== ctx.projectId) {
          throw new NotFoundException("Entity not found in this project");
        }
        return {
          id: entity.id,
          type: entity.type,
          title: entity.title,
          status: entity.status,
          version: entity.version,
          payload: parseJsonSafe<Record<string, unknown>>(entity.payloadJson, {}),
        };
      }
      case "artifact.read": {
        await this.authz.assertProjectAccess(ctx.userId, ctx.projectId);
        const artifactId = input.artifactId;
        if (typeof artifactId !== "string" || !artifactId) {
          throw new BadRequestException("artifact.read needs artifactId.");
        }
        const artifact = await this.artifacts.getArtifact(ctx.userId, artifactId);
        if (artifact.projectId !== ctx.projectId) {
          throw new NotFoundException("Artifact not found in this project");
        }
        return artifact;
      }
      case "artifact.create_draft": {
        const parsed = createArtifactSchema.safeParse({
          type: input.type ?? "DOCUMENT",
          title: input.title,
          contentFormat: input.contentFormat ?? "TEXT",
          content: input.content ?? "",
        });
        if (!parsed.success) {
          throw new BadRequestException(parsed.error.issues.map((i) => i.message).join("; "));
        }
        // Drafts only: status is forced to DRAFT. ACTIVE is never created by a tool.
        const created = await this.artifacts.createArtifact(ctx.userId, ctx.projectId, {
          ...parsed.data,
          status: "DRAFT",
        });
        return created;
      }
      case "artifact.update_draft": {
        const artifactId = input.artifactId;
        const expectedVersion = input.expectedVersion;
        if (typeof artifactId !== "string" || !artifactId) {
          throw new BadRequestException("artifact.update_draft needs artifactId.");
        }
        if (typeof expectedVersion !== "number" || !Number.isInteger(expectedVersion)) {
          throw new BadRequestException("artifact.update_draft needs expectedVersion.");
        }
        const current = await this.artifacts.getArtifact(ctx.userId, artifactId);
        if (current.projectId !== ctx.projectId) {
          throw new NotFoundException("Artifact not found in this project");
        }
        // Sandbox rule: agents never edit approved artifacts, and draft edits
        // are staged for a person to approve. Status arguments are ignored.
        if (current.status !== "DRAFT") {
          throw new ForbiddenException(
            "Agents cannot modify approved artifacts. Only DRAFT artifacts can be staged.",
          );
        }
        const proposed = typeof input.content === "string" ? input.content : current.content;
        const staged = await this.staged.proposeEdit({
          userId: ctx.userId,
          projectId: ctx.projectId,
          artifactId,
          baseVersion: expectedVersion,
          proposedContent: proposed,
        });
        return { stagedChange: staged, applied: false };
      }
      case "knowledge.search": {
        await this.authz.assertProjectAccess(ctx.userId, ctx.projectId);
        const query = input.query;
        if (typeof query !== "string" || !query.trim()) {
          throw new BadRequestException("knowledge.search needs a query.");
        }
        const limit = typeof input.limit === "number" ? Math.min(20, Math.max(1, input.limit)) : 5;
        const result = await this.knowledge.search(ctx.userId, ctx.projectId, {
          query,
          mode: "keyword",
          limit,
        });
        return result.hits;
      }
      default:
        throw new BadRequestException(`Unknown tool: ${tool}`);
    }
  }
}

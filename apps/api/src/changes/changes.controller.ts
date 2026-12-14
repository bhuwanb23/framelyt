import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { prisma } from "@onesource/database";
import {
  impactRequestSchema,
  type ArtifactDiff,
  type ChangeRecordDto,
  type ImpactReport,
  type ImpactRequestInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { ChangesService } from "./changes.service.js";
import { ImpactService } from "./impact.service.js";
import { diffArtifactFields, diffText } from "./diff.engine.js";

/**
 * Phase 2.10 read endpoints. Writes record changes inside the domain services.
 * History reads need project membership; outsiders get 404.
 */
@ApiTags("changes")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ChangesController {
  constructor(
    @Inject(ChangesService) private readonly changes: ChangesService,
    @Inject(ImpactService) private readonly impact: ImpactService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  @Get("projects/:id/changes")
  @ApiOperation({ summary: "Recent change records in a project (member only)" })
  projectChanges(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ChangeRecordDto[]> {
    return this.changes.listForProject(req.user?.id ?? "", id);
  }

  @Get("entities/:id/changes")
  @ApiOperation({ summary: "Change history of one entity (member only)" })
  entityChanges(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ChangeRecordDto[]> {
    return this.changes.listForEntity(req.user?.id ?? "", id);
  }

  @Get("artifacts/:id/changes")
  @ApiOperation({ summary: "Change history of one artifact (member only)" })
  artifactChanges(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ChangeRecordDto[]> {
    return this.changes.listForArtifact(req.user?.id ?? "", id);
  }

  @Get("artifacts/:id/diff")
  @ApiOperation({ summary: "Text and header diff between two revisions (member only)" })
  async artifactDiff(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ): Promise<ArtifactDiff> {
    const artifact = await prisma.artifact.findUnique({ where: { id } });
    if (!artifact) {
      throw new NotFoundException("Artifact not found");
    }
    await this.authz.assertProjectAccess(req.user?.id ?? "", artifact.projectId);
    const fromVersion = Number.parseInt(from ?? "", 10);
    const toVersion = Number.parseInt(to ?? "", 10);
    if (
      !Number.isInteger(fromVersion) ||
      !Number.isInteger(toVersion) ||
      fromVersion < 1 ||
      toVersion < 1
    ) {
      throw new BadRequestException("Query ?from= and ?to= need version numbers.");
    }
    const [a, b] = await Promise.all([
      prisma.artifactRevision.findUnique({
        where: { artifactId_version: { artifactId: id, version: fromVersion } },
      }),
      prisma.artifactRevision.findUnique({
        where: { artifactId_version: { artifactId: id, version: toVersion } },
      }),
    ]);
    if (!a || !b) throw new BadRequestException("Version not found for this artifact");
    return {
      artifactId: id,
      fromVersion,
      toVersion,
      textDiff: diffText(a.content, b.content),
      fields: diffArtifactFields(
        { title: artifact.title, status: artifact.status, contentFormat: a.contentFormat },
        { title: artifact.title, status: artifact.status, contentFormat: b.contentFormat },
      ),
    };
  }

  @Post("entities/:id/impact")
  @ApiOperation({ summary: "Inferred impact of changing this entity (member only)" })
  analyse(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(impactRequestSchema)) body: ImpactRequestInput,
  ): Promise<ImpactReport> {
    return this.impact.analyse(req.user?.id ?? "", id, {
      maxDepth: body.maxDepth,
      changedFields: body.changedFields,
    });
  }
}

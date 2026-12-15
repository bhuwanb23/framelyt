import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  artifactActionSchema,
  createArtifactSchema,
  duplicateArtifactSchema,
  restoreArtifactSchema,
  updateArtifactSchema,
  type ArtifactActionInput,
  type ArtifactDto,
  type ArtifactRevisionDto,
  type ArtifactSummaryDto,
  type CreateArtifactInput,
  type DuplicateArtifactInput,
  type RestoreArtifactInput,
  type UpdateArtifactInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ArtifactsService } from "./artifacts.service.js";

@ApiTags("artifacts")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ArtifactsController {
  constructor(@Inject(ArtifactsService) private readonly artifacts: ArtifactsService) {}

  @Post("projects/:id/artifacts")
  @ApiOperation({ summary: "Create an artifact (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createArtifactSchema)) body: CreateArtifactInput,
  ): Promise<ArtifactDto> {
    return this.artifacts.createArtifact(req.user?.id ?? "", id, body);
  }

  @Get("projects/:id/artifacts")
  @ApiOperation({ summary: "List artifact summaries in a project (member only)" })
  list(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ArtifactSummaryDto[]> {
    return this.artifacts.listArtifacts(req.user?.id ?? "", id);
  }

  @Get("artifacts/:id")
  @ApiOperation({ summary: "Get artifact with current content (member only)" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ArtifactDto> {
    return this.artifacts.getArtifact(req.user?.id ?? "", id);
  }

  @Patch("artifacts/:id")
  @ApiOperation({
    summary: "Edit content (new revision) or title/status (member+; needs expectedVersion)",
  })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateArtifactSchema)) body: UpdateArtifactInput,
  ): Promise<ArtifactDto> {
    return this.artifacts.updateArtifact(req.user?.id ?? "", id, body);
  }

  @Get("artifacts/:id/versions")
  @ApiOperation({ summary: "List all revisions, oldest first (member only)" })
  listVersions(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ArtifactRevisionDto[]> {
    return this.artifacts.listVersions(req.user?.id ?? "", id);
  }

  @Get("artifacts/:id/versions/:version")
  @ApiOperation({ summary: "Get one old revision (member only)" })
  getVersion(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("version", ParseIntPipe) version: number,
  ): Promise<ArtifactRevisionDto> {
    return this.artifacts.getVersion(req.user?.id ?? "", id, version);
  }

  @Post("artifacts/:id/restore")
  @ApiOperation({ summary: "Restore an old version by copying it forward (member+)" })
  restore(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(restoreArtifactSchema)) body: RestoreArtifactInput,
  ): Promise<ArtifactDto> {
    return this.artifacts.restoreArtifact(req.user?.id ?? "", id, body);
  }

  @Post("artifacts/:id/duplicate")
  @ApiOperation({ summary: "Copy an artifact as a new DRAFT (member+)" })
  duplicate(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(duplicateArtifactSchema)) body: DuplicateArtifactInput,
  ): Promise<ArtifactDto> {
    return this.artifacts.duplicateArtifact(req.user?.id ?? "", id, body);
  }

  @Post("artifacts/:id/archive")
  @ApiOperation({ summary: "Archive an artifact (member+; status only)" })
  archive(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(artifactActionSchema)) body: ArtifactActionInput,
  ): Promise<ArtifactDto> {
    return this.artifacts.archiveArtifact(req.user?.id ?? "", id, body);
  }

  @Post("artifacts/:id/restore-status")
  @ApiOperation({ summary: "Restore an archived artifact to ACTIVE (member+)" })
  restoreStatus(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(artifactActionSchema)) body: ArtifactActionInput,
  ): Promise<ArtifactDto> {
    return this.artifacts.restoreArtifactStatus(req.user?.id ?? "", id, body);
  }
}

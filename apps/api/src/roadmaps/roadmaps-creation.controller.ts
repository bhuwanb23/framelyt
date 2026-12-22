import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  applyRoadmapPreviewInputSchema,
  applyRoadmapTemplateInputSchema,
  createRoadmapFromRequirementsInputSchema,
  createRoadmapTemplateInputSchema,
  duplicateRoadmapInputSchema,
  importRoadmapItemsInputSchema,
  type ApplyRoadmapPreviewInput,
  type ApplyRoadmapTemplateInput,
  type CreateRoadmapFromRequirementsInput,
  type CreateRoadmapTemplateInput,
  type DuplicateRoadmapInput,
  type ImportRoadmapItemsInput,
  type RoadmapDto,
  type RoadmapItemDto,
  type RoadmapTemplateDto,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsCreationService } from "./roadmaps-creation.service.js";

/**
 * Stage 3.9.4/3.9.5 creation routes: templates (built-in + custom),
 * create-from-requirements, duplicate, import, AI preview apply.
 */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsCreationController {
  constructor(
    @Inject(RoadmapsCreationService) private readonly creation: RoadmapsCreationService,
  ) {}

  @Post("projects/:id/roadmaps/apply-template")
  @ApiOperation({ summary: "Create a roadmap from a built-in or custom template (member+)" })
  applyTemplate(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(applyRoadmapTemplateInputSchema))
    body: ApplyRoadmapTemplateInput,
  ): Promise<RoadmapDto> {
    return this.creation.applyTemplate(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/roadmaps/from-requirements")
  @ApiOperation({ summary: "Create a roadmap from approved requirements (member+)" })
  fromRequirements(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createRoadmapFromRequirementsInputSchema))
    body: CreateRoadmapFromRequirementsInput,
  ): Promise<RoadmapDto> {
    return this.creation.createFromRequirements(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/roadmap-templates")
  @ApiOperation({ summary: "Save a custom roadmap template (member+)" })
  createTemplate(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createRoadmapTemplateInputSchema))
    body: CreateRoadmapTemplateInput,
  ): Promise<RoadmapTemplateDto> {
    return this.creation.createCustomTemplate(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/roadmap-templates")
  @ApiOperation({ summary: "List custom roadmap templates" })
  listTemplates(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<RoadmapTemplateDto[]> {
    return this.creation.listCustomTemplates(req.user?.id ?? "", projectId);
  }

  @Post("roadmaps/:id/duplicate")
  @ApiOperation({ summary: "Duplicate a roadmap with its items and dependencies (member+)" })
  duplicate(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(duplicateRoadmapInputSchema)) body: DuplicateRoadmapInput,
  ): Promise<RoadmapDto> {
    return this.creation.duplicateRoadmap(req.user?.id ?? "", roadmapId, body ?? {});
  }

  @Post("roadmaps/:id/items/import")
  @ApiOperation({ summary: "Import planning items into a roadmap (member+)" })
  importItems(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(importRoadmapItemsInputSchema)) body: ImportRoadmapItemsInput,
  ): Promise<RoadmapItemDto[]> {
    return this.creation.importItems(req.user?.id ?? "", roadmapId, body);
  }

  @Post("projects/:id/roadmaps/generate-apply")
  @ApiOperation({ summary: "Apply an approved AI roadmap preview (member+)" })
  generateApply(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(applyRoadmapPreviewInputSchema))
    body: ApplyRoadmapPreviewInput,
  ): Promise<RoadmapDto> {
    return this.creation.applyPreview(req.user?.id ?? "", projectId, body);
  }
}

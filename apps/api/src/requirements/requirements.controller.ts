import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  bulkCreateRequirementsInputSchema,
  bulkPrioritizeInputSchema,
  bulkTransitionInputSchema,
  createRequirementInputSchema,
  requirementListQuerySchema,
  updateRequirementInputSchema,
  type BulkCreateRequirementsInput,
  type BulkCreateRequirementsResult,
  type BulkPrioritizeInput,
  type BulkPrioritizeResult,
  type BulkTransitionInput,
  type BulkTransitionResult,
  type CreateRequirementInput,
  type RequirementDto,
  type RequirementHierarchyNode,
  type RequirementListQuery,
  type ScopeWarning,
  type UpdateRequirementInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { PrioritizationService } from "./prioritization.service.js";
import { RequirementsService } from "./requirements.service.js";

/**
 * Stage 3.8 requirements routes. Requirements are ProductEntity rows of
 * type REQUIREMENT; `:id` is the project id on project routes and the
 * entity id on requirement routes. All routes require auth (401) and
 * project access (outsider 404, viewer 403 on writes).
 */
@ApiTags("requirements")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RequirementsController {
  constructor(
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
    @Inject(PrioritizationService) private readonly prioritization: PrioritizationService,
  ) {}

  @Post("projects/:id/requirements")
  @ApiOperation({ summary: "Create a requirement (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createRequirementInputSchema)) body: CreateRequirementInput,
  ): Promise<RequirementDto> {
    return this.requirements.createRequirement(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/requirements")
  @ApiOperation({ summary: "List requirements in a project" })
  list(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Query(new ZodValidationPipe(requirementListQuerySchema)) query: RequirementListQuery,
  ): Promise<RequirementDto[]> {
    return this.requirements.listRequirements(req.user?.id ?? "", projectId, query);
  }

  @Post("projects/:id/requirements/bulk")
  @ApiOperation({ summary: "Bulk-create requirements from a preview (member+)" })
  bulkCreate(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(bulkCreateRequirementsInputSchema))
    body: BulkCreateRequirementsInput,
  ): Promise<BulkCreateRequirementsResult> {
    return this.requirements.bulkCreateRequirements(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/requirements/hierarchy")
  @ApiOperation({ summary: "Requirement parent/child hierarchy tree" })
  hierarchy(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<RequirementHierarchyNode[]> {
    return this.requirements.getHierarchy(req.user?.id ?? "", projectId);
  }

  @Post("projects/:id/requirements/bulk-prioritize")
  @ApiOperation({ summary: "Bulk-update scope/priority/prioritization (member+)" })
  bulkPrioritize(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(bulkPrioritizeInputSchema)) body: BulkPrioritizeInput,
  ): Promise<BulkPrioritizeResult> {
    return this.prioritization.bulkPrioritize(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/requirements/bulk-transition")
  @ApiOperation({ summary: "Bulk lifecycle transitions with per-item results (member+)" })
  bulkTransition(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(bulkTransitionInputSchema)) body: BulkTransitionInput,
  ): Promise<BulkTransitionResult> {
    return this.prioritization.bulkTransition(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/requirements/scope-warnings")
  @ApiOperation({ summary: "Scope dependency warnings (3.8.13)" })
  scopeWarnings(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<ScopeWarning[]> {
    return this.prioritization.getScopeWarnings(req.user?.id ?? "", projectId);
  }

  @Get("requirements/:id")
  @ApiOperation({ summary: "Requirement detail" })
  detail(@Req() req: AuthedRequest, @Param("id") entityId: string): Promise<RequirementDto> {
    return this.requirements.getRequirement(req.user?.id ?? "", entityId);
  }

  @Patch("requirements/:id")
  @ApiOperation({ summary: "Update a requirement (member+, version-checked)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Body(new ZodValidationPipe(updateRequirementInputSchema)) body: UpdateRequirementInput,
  ): Promise<RequirementDto> {
    return this.requirements.updateRequirement(req.user?.id ?? "", entityId, body);
  }
}

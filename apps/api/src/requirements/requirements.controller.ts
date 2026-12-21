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
  createRequirementInputSchema,
  requirementListQuerySchema,
  updateRequirementInputSchema,
  type CreateRequirementInput,
  type RequirementDto,
  type RequirementListQuery,
  type UpdateRequirementInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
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
  constructor(@Inject(RequirementsService) private readonly requirements: RequirementsService) {}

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

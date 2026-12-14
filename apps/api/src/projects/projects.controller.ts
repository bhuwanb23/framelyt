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
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createProjectSchema,
  updateProjectSchema,
  type CreateProjectInput,
  type ProjectDto,
  type UpdateProjectInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard";
import { ProjectsService } from "./projects.service";

@ApiTags("projects")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ProjectsController {
  constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  @Get("workspaces/:workspaceId/projects")
  @ApiOperation({
    summary:
      "List projects in a workspace (member only; archived hidden unless includeArchived=true)",
  })
  list(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Query("includeArchived") includeArchived?: string,
  ): Promise<ProjectDto[]> {
    return this.projects.listForWorkspace(req.user?.id ?? "", workspaceId, {
      includeArchived: includeArchived === "true",
    });
  }

  @Post("workspaces/:workspaceId/projects")
  @ApiOperation({ summary: "Create a project (member+; creator is owner)" })
  create(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Body(new ZodValidationPipe(createProjectSchema)) body: CreateProjectInput,
  ): Promise<ProjectDto> {
    return this.projects.createForWorkspace(req.user?.id ?? "", workspaceId, body);
  }

  @Get("projects/:id")
  @ApiOperation({ summary: "Get one project (member only)" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ProjectDto> {
    return this.projects.getForUser(req.user?.id ?? "", id);
  }

  @Patch("projects/:id")
  @ApiOperation({ summary: "Update project (member+; needs expectedUpdatedAt)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateProjectSchema)) body: UpdateProjectInput,
  ): Promise<ProjectDto> {
    return this.projects.updateForUser(req.user?.id ?? "", id, body);
  }

  @Post("projects/:id/archive")
  @ApiOperation({ summary: "Archive project (member+)" })
  archive(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ProjectDto> {
    return this.projects.archiveForUser(req.user?.id ?? "", id);
  }

  @Post("projects/:id/restore")
  @ApiOperation({ summary: "Restore archived project to ACTIVE (member+)" })
  restore(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ProjectDto> {
    return this.projects.restoreForUser(req.user?.id ?? "", id);
  }
}

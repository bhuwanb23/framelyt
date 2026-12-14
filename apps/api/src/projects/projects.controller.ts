import { Body, Controller, Get, Param, Post, Req, UseGuards, Inject } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { createProjectSchema, type CreateProjectInput, type ProjectDto } from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard";
import { ProjectsService } from "./projects.service";

@ApiTags("projects")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/projects")
@UseGuards(AuthGuard)
export class ProjectsController {
  constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  @Get()
  @ApiOperation({ summary: "List projects in a workspace (member only)" })
  list(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
  ): Promise<ProjectDto[]> {
    return this.projects.listForWorkspace(req.user?.id ?? "", workspaceId);
  }

  @Post()
  @ApiOperation({ summary: "Create a project in a workspace (member only)" })
  create(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Body(new ZodValidationPipe(createProjectSchema)) body: CreateProjectInput,
  ): Promise<ProjectDto> {
    return this.projects.createForWorkspace(req.user?.id ?? "", workspaceId, body);
  }
}

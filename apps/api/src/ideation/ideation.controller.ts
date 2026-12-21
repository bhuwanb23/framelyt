import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createIdeaInputSchema,
  updateIdeaInputSchema,
  type ClarifyOutput,
  type CreateIdeaInput,
  type Idea,
  type IdeaDetail,
  type UpdateIdeaInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { IdeationAiService } from "./ideation-ai.service.js";
import { IdeationService } from "./ideation.service.js";

/**
 * Stage 3.7 idea routes. Ideas belong to one project; `:id` on idea routes
 * is the idea id, on project routes the project id. All routes require auth
 * (401) and project access (outsider 404, viewer 403 on writes).
 */
@ApiTags("ideation")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class IdeationController {
  constructor(
    @Inject(IdeationService) private readonly ideas: IdeationService,
    @Inject(IdeationAiService) private readonly ai: IdeationAiService,
  ) {}

  @Post("projects/:id/ideas")
  @ApiOperation({ summary: "Capture a raw idea (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createIdeaInputSchema)) body: CreateIdeaInput,
  ): Promise<Idea> {
    return this.ideas.createIdea(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/ideas")
  @ApiOperation({ summary: "List ideas in a project" })
  list(@Req() req: AuthedRequest, @Param("id") projectId: string): Promise<Idea[]> {
    return this.ideas.listIdeas(req.user?.id ?? "", projectId);
  }

  @Get("ideas/:id")
  @ApiOperation({ summary: "Idea detail with concepts and branches" })
  detail(@Req() req: AuthedRequest, @Param("id") ideaId: string): Promise<IdeaDetail> {
    return this.ideas.getIdeaDetail(req.user?.id ?? "", ideaId);
  }

  @Patch("ideas/:id")
  @ApiOperation({ summary: "Update an idea (member+, version-checked)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Body(new ZodValidationPipe(updateIdeaInputSchema)) body: UpdateIdeaInput,
  ): Promise<Idea> {
    return this.ideas.updateIdea(req.user?.id ?? "", ideaId, body);
  }

  @Post("ideas/:id/clarify-preview")
  @ApiOperation({ summary: "AI clarifying questions preview (not persisted)" })
  clarify(@Req() req: AuthedRequest, @Param("id") ideaId: string): Promise<ClarifyOutput> {
    return this.ai.clarifyPreview(req.user?.id ?? "", ideaId);
  }
}

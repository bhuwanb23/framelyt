import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createResearchFindingInputSchema,
  createResearchRequestSchema,
  createResearchSourceInputSchema,
  updateResearchRequestSchema,
  type CreateResearchFindingInput,
  type CreateResearchRequestInput,
  type CreateResearchSourceInput,
  type ResearchFinding,
  type ResearchPlanDto,
  type ResearchRunDto,
  type ResearchSessionDetail,
  type ResearchSource,
  type UpdateResearchRequestInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { ResearchService } from "./research.service.js";

/**
 * Stage 3.5.3: research session routes.
 * Sessions belong to one project. `:id` is the session id; project-scoped
 * routes use the project id. All routes require auth (401) and project
 * access (outsider 404, viewer 403 on writes).
 */
@ApiTags("research")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ResearchController {
  constructor(@Inject(ResearchService) private readonly research: ResearchService) {}

  @Post("projects/:id/research")
  @ApiOperation({ summary: "Create a research session (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createResearchRequestSchema)) body: CreateResearchRequestInput,
  ): Promise<ResearchSessionDetail> {
    return this.research.createSession(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/research")
  @ApiOperation({ summary: "List research sessions in a project (member only)" })
  list(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<ResearchSessionDetail[]> {
    return this.research.listSessions(req.user?.id ?? "", projectId);
  }

  @Get("research/:id")
  @ApiOperation({ summary: "Get one research session with its latest plan and counts" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchSessionDetail> {
    return this.research.getSession(req.user?.id ?? "", id);
  }

  @Patch("research/:id")
  @ApiOperation({ summary: "Update a research session or its status (member+)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateResearchRequestSchema)) body: UpdateResearchRequestInput,
  ): Promise<ResearchSessionDetail> {
    return this.research.updateSession(req.user?.id ?? "", id, body);
  }

  @Post("research/:id/plan")
  @ApiOperation({ summary: "Generate the baseline investigation plan for a session (member+)" })
  plan(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchPlanDto> {
    return this.research.planSession(req.user?.id ?? "", id);
  }

  @Post("research/:id/runs")
  @ApiOperation({ summary: "Queue a research run from an approved plan (member+)" })
  createRun(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchRunDto> {
    return this.research.createRun(req.user?.id ?? "", id);
  }

  @Get("research/:id/runs")
  @ApiOperation({ summary: "List research runs for a session" })
  listRuns(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchRunDto[]> {
    return this.research.listRuns(req.user?.id ?? "", id);
  }

  @Get("research/:id/sources")
  @ApiOperation({ summary: "List captured sources for a session" })
  listSources(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchSource[]> {
    return this.research.listSources(req.user?.id ?? "", id);
  }

  @Post("research/:id/sources")
  @ApiOperation({ summary: "Add a captured source to a session (member+)" })
  addSource(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createResearchSourceInputSchema)) body: CreateResearchSourceInput,
  ): Promise<ResearchSource> {
    return this.research.addSource(req.user?.id ?? "", id, body);
  }

  @Get("research/:id/findings")
  @ApiOperation({ summary: "List findings with their evidence source ids" })
  listFindings(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchFinding[]> {
    return this.research.listFindings(req.user?.id ?? "", id);
  }

  @Post("research/:id/findings")
  @ApiOperation({ summary: "Add a finding with evidence source ids (member+)" })
  addFinding(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createResearchFindingInputSchema)) body: CreateResearchFindingInput,
  ): Promise<ResearchFinding> {
    return this.research.addFinding(req.user?.id ?? "", id, body);
  }

  @Post("research/:id/findings/:findingId/save-to-brain")
  @ApiOperation({ summary: "Save a finding to Product Brain as a DRAFT insight (member+)" })
  saveFinding(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("findingId") findingId: string,
  ): Promise<ResearchFinding> {
    return this.research.saveFindingToBrain(req.user?.id ?? "", id, findingId);
  }
}

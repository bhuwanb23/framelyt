import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  brainstormPreviewInputSchema,
  bulkCreateConceptsInputSchema,
  createConceptInputSchema,
  explorePreviewInputSchema,
  updateConceptInputSchema,
  type BrainstormOutput,
  type BrainstormPreviewInput,
  type BulkCreateConceptsInput,
  type Concept,
  type CreateConceptInput,
  type ExploreOutput,
  type ExplorePreviewInput,
  type UpdateConceptInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { ConceptService } from "./concept.service.js";
import { IdeationAiService } from "./ideation-ai.service.js";

/**
 * Stage 3.7 concept routes (3.7.5–3.7.7). `:id` on idea routes is the idea
 * id, on concept routes the concept id. Auth (401) + project access
 * (outsider 404, viewer 403 on writes) everywhere.
 */
@ApiTags("ideation-concepts")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ConceptController {
  constructor(
    @Inject(ConceptService) private readonly concepts: ConceptService,
    @Inject(IdeationAiService) private readonly ai: IdeationAiService,
  ) {}

  @Post("ideas/:id/concepts")
  @ApiOperation({ summary: "Create a concept from a draft (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Body(new ZodValidationPipe(createConceptInputSchema)) body: CreateConceptInput,
  ): Promise<Concept> {
    return this.concepts.createConcept(req.user?.id ?? "", ideaId, body);
  }

  @Post("ideas/:id/concepts/bulk")
  @ApiOperation({ summary: "Apply brainstorm selections (member+, deduped by title)" })
  bulkCreate(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Body(new ZodValidationPipe(bulkCreateConceptsInputSchema)) body: BulkCreateConceptsInput,
  ): Promise<{ created: Concept[]; skippedTitles: string[] }> {
    return this.concepts.bulkCreateConcepts(req.user?.id ?? "", ideaId, body);
  }

  @Get("ideas/:id/concepts")
  @ApiOperation({ summary: "List concepts for an idea" })
  list(@Req() req: AuthedRequest, @Param("id") ideaId: string): Promise<Concept[]> {
    return this.concepts.listConcepts(req.user?.id ?? "", ideaId);
  }

  @Get("concepts/:id")
  @ApiOperation({ summary: "Get one concept" })
  detail(@Req() req: AuthedRequest, @Param("id") conceptId: string): Promise<Concept> {
    return this.concepts.getConcept(req.user?.id ?? "", conceptId);
  }

  @Patch("concepts/:id")
  @ApiOperation({ summary: "Update a concept (member+, version-checked)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(updateConceptInputSchema)) body: UpdateConceptInput,
  ): Promise<Concept> {
    return this.concepts.updateConcept(req.user?.id ?? "", conceptId, body);
  }

  @Post("ideas/:id/explore-preview")
  @ApiOperation({ summary: "AI explore directions preview (not persisted)" })
  explore(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Body(new ZodValidationPipe(explorePreviewInputSchema)) body: ExplorePreviewInput,
  ): Promise<ExploreOutput> {
    return this.ai.explorePreview(req.user?.id ?? "", ideaId, body);
  }

  @Post("ideas/:id/brainstorm-preview")
  @ApiOperation({ summary: "AI brainstorm alternatives preview (not persisted)" })
  brainstorm(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Body(new ZodValidationPipe(brainstormPreviewInputSchema)) body: BrainstormPreviewInput,
  ): Promise<BrainstormOutput> {
    return this.ai.brainstormPreview(req.user?.id ?? "", ideaId, body);
  }
}

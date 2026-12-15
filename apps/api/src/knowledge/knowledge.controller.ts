import { Body, Controller, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  ingestRequestSchema,
  searchRequestSchema,
  type IngestRequestInput,
  type IngestResultDto,
  type SearchRequestInput,
  type SearchResultDto,
  workspaceSearchRequestSchema,
  type WorkspaceSearchRequestInput,
  type WorkspaceSearchResultDto,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { KnowledgeService } from "./knowledge.service.js";

@ApiTags("knowledge")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class KnowledgeController {
  constructor(@Inject(KnowledgeService) private readonly knowledge: KnowledgeService) {}

  @Post("workspaces/:id/search")
  @ApiOperation({ summary: "Workspace-wide keyword search for the IDE (member only)" })
  searchWorkspace(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(workspaceSearchRequestSchema)) body: WorkspaceSearchRequestInput,
  ): Promise<WorkspaceSearchResultDto> {
    return this.knowledge.searchWorkspace(req.user?.id ?? "", id, body);
  }

  @Post("projects/:id/knowledge/ingest")
  @ApiOperation({ summary: "Ingest text, an artifact, or an entity into chunks (member+)" })
  ingest(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(ingestRequestSchema)) body: IngestRequestInput,
  ): Promise<IngestResultDto> {
    return this.knowledge.ingest(req.user?.id ?? "", id, body);
  }

  @Post("projects/:id/search")
  @ApiOperation({ summary: "Keyword search over project knowledge (member only)" })
  search(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(searchRequestSchema)) body: SearchRequestInput,
  ): Promise<SearchResultDto> {
    return this.knowledge.search(req.user?.id ?? "", id, body);
  }
}

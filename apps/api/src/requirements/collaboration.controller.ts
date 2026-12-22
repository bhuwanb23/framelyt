import { Body, Controller, Delete, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import {
  addRequirementBranchItemInputSchema,
  createRequirementBranchInputSchema,
  createRequirementCommentInputSchema,
  createRequirementSavedFilterInputSchema,
  mergeRequirementBranchInputSchema,
  type AddRequirementBranchItemInput,
  type CreateRequirementBranchInput,
  type CreateRequirementCommentInput,
  type CreateRequirementSavedFilterInput,
  type MergeRequirementBranchInput,
  type MergeRequirementBranchResult,
  type RequirementActivityEntry,
  type RequirementBranchCompare,
  type RequirementBranchDetail,
  type RequirementBranchItemDto,
  type RequirementBranchSummary,
  type RequirementCommentDto,
  type RequirementSavedFilterDto,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { BranchesService } from "./branches.service.js";
import { CommentsService } from "./comments.service.js";
import { SavedFiltersService } from "./saved-filters.service.js";

const branchCompareBodySchema = z
  .object({ againstBranchId: z.string().min(1).nullable().optional() })
  .strict();

/**
 * Stage 3.8.20 collaboration & advanced UX: comments/mentions, activity
 * timeline, saved filters, requirement branches (compare + selective
 * merge). Authz mirrors every other requirements route family.
 */
@ApiTags("requirements")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class CollaborationController {
  constructor(
    @Inject(CommentsService) private readonly comments: CommentsService,
    @Inject(BranchesService) private readonly branches: BranchesService,
    @Inject(SavedFiltersService) private readonly savedFilters: SavedFiltersService,
  ) {}

  // ---- comments + activity ----

  @Post("requirements/:id/comments")
  @ApiOperation({ summary: "Add a comment to a requirement (member+)" })
  createComment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createRequirementCommentInputSchema))
    body: CreateRequirementCommentInput,
  ): Promise<RequirementCommentDto> {
    return this.comments.createComment(req.user?.id ?? "", id, body);
  }

  @Get("requirements/:id/comments")
  @ApiOperation({ summary: "List requirement comments" })
  listComments(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<RequirementCommentDto[]> {
    return this.comments.listComments(req.user?.id ?? "", id);
  }

  @Post("requirements/:id/comments/:commentId/resolve")
  @ApiOperation({ summary: "Resolve a comment (member+, idempotent)" })
  resolveComment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("commentId") commentId: string,
  ): Promise<RequirementCommentDto> {
    return this.comments.resolveComment(req.user?.id ?? "", id, commentId);
  }

  @Get("requirements/:id/activity")
  @ApiOperation({ summary: "Unified activity timeline for a requirement" })
  getActivity(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<RequirementActivityEntry[]> {
    return this.comments.getActivity(req.user?.id ?? "", id);
  }

  // ---- saved filters ----

  @Post("projects/:projectId/requirements/saved-filters")
  @ApiOperation({ summary: "Save a navigator filter (member+)" })
  createSavedFilter(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createRequirementSavedFilterInputSchema))
    body: CreateRequirementSavedFilterInput,
  ): Promise<RequirementSavedFilterDto> {
    return this.savedFilters.createFilter(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/requirements/saved-filters")
  @ApiOperation({ summary: "List my saved requirement filters" })
  listSavedFilters(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<RequirementSavedFilterDto[]> {
    return this.savedFilters.listFilters(req.user?.id ?? "", projectId);
  }

  @Delete("projects/:projectId/requirements/saved-filters/:filterId")
  @ApiOperation({ summary: "Delete one of my saved filters" })
  async deleteSavedFilter(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("filterId") filterId: string,
  ): Promise<{ deleted: true }> {
    await this.savedFilters.deleteFilter(req.user?.id ?? "", projectId, filterId);
    return { deleted: true };
  }

  // ---- requirement branches ----

  @Post("projects/:projectId/requirements/branches")
  @ApiOperation({ summary: "Create a requirement branch (member+)" })
  createBranch(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createRequirementBranchInputSchema))
    body: CreateRequirementBranchInput,
  ): Promise<RequirementBranchSummary> {
    return this.branches.createBranch(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/requirements/branches")
  @ApiOperation({ summary: "List requirement branches in a project" })
  listBranches(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<RequirementBranchSummary[]> {
    return this.branches.listBranches(req.user?.id ?? "", projectId);
  }

  @Get("requirements/branches/:branchId")
  @ApiOperation({ summary: "Branch detail with items and canonical values" })
  getBranch(
    @Req() req: AuthedRequest,
    @Param("branchId") branchId: string,
  ): Promise<RequirementBranchDetail> {
    return this.branches.getBranch(req.user?.id ?? "", branchId);
  }

  @Post("requirements/branches/:branchId/items")
  @ApiOperation({ summary: "Add a requirement to a branch (member+)" })
  addBranchItem(
    @Req() req: AuthedRequest,
    @Param("branchId") branchId: string,
    @Body(new ZodValidationPipe(addRequirementBranchItemInputSchema))
    body: AddRequirementBranchItemInput,
  ): Promise<RequirementBranchItemDto> {
    return this.branches.addItem(req.user?.id ?? "", branchId, body);
  }

  @Delete("requirements/branches/:branchId/items/:itemId")
  @ApiOperation({ summary: "Remove an item from a branch (member+)" })
  async removeBranchItem(
    @Req() req: AuthedRequest,
    @Param("branchId") branchId: string,
    @Param("itemId") itemId: string,
  ): Promise<{ deleted: true }> {
    await this.branches.removeItem(req.user?.id ?? "", branchId, itemId);
    return { deleted: true };
  }

  @Post("requirements/branches/:branchId/compare")
  @ApiOperation({ summary: "Compare a branch against canonical or another branch" })
  compareBranch(
    @Req() req: AuthedRequest,
    @Param("branchId") branchId: string,
    @Body(new ZodValidationPipe(branchCompareBodySchema)) body: { againstBranchId?: string | null },
  ): Promise<RequirementBranchCompare> {
    return this.branches.compare(req.user?.id ?? "", branchId, body.againstBranchId ?? null);
  }

  @Post("requirements/branches/:branchId/merge")
  @ApiOperation({
    summary: "Selectively merge branch overrides into canonical requirements (member+)",
  })
  mergeBranch(
    @Req() req: AuthedRequest,
    @Param("branchId") branchId: string,
    @Body(new ZodValidationPipe(mergeRequirementBranchInputSchema))
    body: MergeRequirementBranchInput,
  ): Promise<MergeRequirementBranchResult> {
    return this.branches.merge(req.user?.id ?? "", branchId, body);
  }
}

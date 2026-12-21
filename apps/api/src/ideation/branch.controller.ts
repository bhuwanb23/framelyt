import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createBranchInputSchema,
  createVariantInputSchema,
  updateBranchInputSchema,
  type Concept,
  type ConceptVariant,
  type CreateBranchInput,
  type CreateVariantInput,
  type IdeaBranch,
  type UpdateBranchInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { BranchService } from "./branch.service.js";

/**
 * Stage 3.7.8 routes: branches under an idea, variants under a concept.
 * Auth (401) + project access (outsider 404, viewer 403 on writes).
 */
@ApiTags("ideation-branches")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class BranchController {
  constructor(@Inject(BranchService) private readonly branches: BranchService) {}

  @Post("ideas/:id/branches")
  @ApiOperation({ summary: "Create a branch (member+)" })
  createBranch(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Body(new ZodValidationPipe(createBranchInputSchema)) body: CreateBranchInput,
  ): Promise<IdeaBranch> {
    return this.branches.createBranch(req.user?.id ?? "", ideaId, body);
  }

  @Get("ideas/:id/branches")
  @ApiOperation({ summary: "List branches for an idea" })
  listBranches(@Req() req: AuthedRequest, @Param("id") ideaId: string): Promise<IdeaBranch[]> {
    return this.branches.listBranches(req.user?.id ?? "", ideaId);
  }

  @Patch("branches/:id")
  @ApiOperation({ summary: "Update a branch (member+)" })
  updateBranch(
    @Req() req: AuthedRequest,
    @Param("id") branchId: string,
    @Body(new ZodValidationPipe(updateBranchInputSchema)) body: UpdateBranchInput,
  ): Promise<IdeaBranch> {
    return this.branches.updateBranch(req.user?.id ?? "", branchId, body);
  }

  @Post("concepts/:id/variants")
  @ApiOperation({ summary: "Create a variant of a concept (member+)" })
  createVariant(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(createVariantInputSchema)) body: CreateVariantInput,
  ): Promise<ConceptVariant> {
    return this.branches.createVariant(req.user?.id ?? "", conceptId, body);
  }

  @Get("concepts/:id/variants")
  @ApiOperation({ summary: "List variants of a concept" })
  listVariants(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
  ): Promise<ConceptVariant[]> {
    return this.branches.listVariants(req.user?.id ?? "", conceptId);
  }

  @Post("variants/:id/promote")
  @ApiOperation({ summary: "Promote a variant into a new concept (member+)" })
  promoteVariant(@Req() req: AuthedRequest, @Param("id") variantId: string): Promise<Concept> {
    return this.branches.promoteVariant(req.user?.id ?? "", variantId);
  }
}

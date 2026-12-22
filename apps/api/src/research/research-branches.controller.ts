import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ResearchBranchCloneService } from "./branches/clone.service.js";

/**
 * 3.5.20 lean branches: duplicate-backed session clones (no merge this stage).
 * Thin controller — all logic lives in ResearchBranchCloneService.
 */
@UseGuards(AuthGuard)
@Controller("research")
export class ResearchBranchesController {
  constructor(
    @Inject(ResearchBranchCloneService) private readonly branches: ResearchBranchCloneService,
  ) {}

  @Post(":id/branches")
  createBranch(@Req() req: AuthedRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.branches.createBranch(req.user?.id ?? "", id, body);
  }

  @Get(":id/branches")
  listBranches(@Req() req: AuthedRequest, @Param("id") id: string) {
    return this.branches.listBranches(req.user?.id ?? "", id);
  }
}

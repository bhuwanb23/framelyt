import { Body, Controller, Delete, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createDependencyInputSchema,
  type CreateDependencyInput,
  type RequirementDependencies,
  type RequirementDependency,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { DependenciesService } from "./dependencies.service.js";

/**
 * Stage 3.8.11 dependency routes (Product Brain Relationship engine).
 * All routes require auth (401) and project access (outsider 404,
 * viewer 403 on writes).
 */
@ApiTags("requirements")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class DependenciesController {
  constructor(@Inject(DependenciesService) private readonly dependencies: DependenciesService) {}

  @Post("requirements/:id/dependencies")
  @ApiOperation({ summary: "Add a dependency (member+; DEPENDS_ON cycles rejected)" })
  add(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Body(new ZodValidationPipe(createDependencyInputSchema)) body: CreateDependencyInput,
  ): Promise<RequirementDependency> {
    return this.dependencies.addDependency(req.user?.id ?? "", entityId, body);
  }

  @Get("requirements/:id/dependencies")
  @ApiOperation({ summary: "Requirement dependencies (outgoing + incoming)" })
  list(@Req() req: AuthedRequest, @Param("id") entityId: string): Promise<RequirementDependencies> {
    return this.dependencies.listDependencies(req.user?.id ?? "", entityId);
  }

  @Delete("dependencies/:id")
  @ApiOperation({ summary: "Remove a dependency (member+)" })
  remove(
    @Req() req: AuthedRequest,
    @Param("id") dependencyId: string,
  ): Promise<RequirementDependency> {
    return this.dependencies.removeDependency(req.user?.id ?? "", dependencyId);
  }
}

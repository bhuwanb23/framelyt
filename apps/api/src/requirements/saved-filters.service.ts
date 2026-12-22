import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  CreateRequirementSavedFilterInput,
  RequirementSavedFilterDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

function toDto(row: {
  id: string;
  projectId: string;
  name: string;
  search: string | null;
  lifecycle: string | null;
  scope: string | null;
  createdAt: Date;
}): RequirementSavedFilterDto {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    search: row.search,
    lifecycle: (row.lifecycle as RequirementSavedFilterDto["lifecycle"]) ?? null,
    scope: (row.scope as RequirementSavedFilterDto["scope"]) ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Stage 3.8.20: per-user saved navigator filters (own rows only). */
@Injectable()
export class SavedFiltersService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async createFilter(
    userId: string,
    projectId: string,
    input: CreateRequirementSavedFilterInput,
  ): Promise<RequirementSavedFilterDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "save requirement filters");
    const row = await prisma.requirementSavedFilter.create({
      data: {
        projectId,
        userId,
        name: input.name,
        search: input.search ?? null,
        lifecycle: input.lifecycle ?? null,
        scope: input.scope ?? null,
      },
    });
    return toDto(row);
  }

  async listFilters(userId: string, projectId: string): Promise<RequirementSavedFilterDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.requirementSavedFilter.findMany({
      where: { projectId, userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map(toDto);
  }

  async deleteFilter(userId: string, projectId: string, filterId: string): Promise<void> {
    await this.authz.assertProjectAccess(userId, projectId);
    const row = await prisma.requirementSavedFilter.findUnique({ where: { id: filterId } });
    if (!row || row.projectId !== projectId || row.userId !== userId) {
      throw new NotFoundException("Saved filter not found");
    }
    await prisma.requirementSavedFilter.delete({ where: { id: filterId } });
  }
}

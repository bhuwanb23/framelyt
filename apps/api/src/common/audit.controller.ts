import { Controller, Get, Inject, Param, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import type { AuditEventDto } from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { AuditService } from "./audit.service.js";

@ApiTags("audit")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/audit")
@UseGuards(AuthGuard)
export class AuditController {
  constructor(@Inject(AuditService) private readonly audit: AuditService) {}

  @Get()
  @ApiOperation({
    summary: "Audit history for one workspace (member only). Newest first. Use entityId to filter.",
  })
  list(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Query("entityId") entityId?: string,
    @Query("limit") limit?: string,
  ): Promise<AuditEventDto[]> {
    return this.audit.listForWorkspace(req.user?.id ?? "", workspaceId, {
      ...(entityId ? { entityId } : {}),
      ...(limit ? { limit: Number(limit) } : {}),
    });
  }
}

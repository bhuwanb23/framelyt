import { Body, Controller, Get, Inject, Param, Patch, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import type { CollaborationPreferenceDto, NotificationInboxItem } from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { NotificationsService } from "./notifications.service.js";

// Stage 3.15.15: notification inbox + collaboration preferences.

@ApiTags("collaboration-notifications")
@ApiBearerAuth()
@Controller("notifications")
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  @Get("inbox")
  @ApiOperation({ summary: "List the caller's notifications (optionally workspace-scoped)" })
  inbox(
    @Req() req: AuthedRequest,
    @Query("workspaceId") workspaceId?: string,
    @Query("unreadOnly") unreadOnly?: string,
    @Query("limit") limit?: string,
    @Query("before") before?: string,
  ): Promise<NotificationInboxItem[]> {
    return this.notifications.listInbox(req.user?.id ?? "", {
      workspaceId: workspaceId || undefined,
      unreadOnly: unreadOnly === "true",
      limit: limit ? Number(limit) : undefined,
      before: before || undefined,
    });
  }

  @Get("unread-count")
  @ApiOperation({ summary: "Unread notification count for the caller" })
  unreadCount(
    @Req() req: AuthedRequest,
    @Query("workspaceId") workspaceId?: string,
  ): Promise<{ count: number }> {
    return this.notifications.unreadCount(req.user?.id ?? "", workspaceId || undefined);
  }

  @Patch("read-all")
  @ApiOperation({ summary: "Mark all of the caller's notifications read" })
  readAll(
    @Req() req: AuthedRequest,
    @Query("workspaceId") workspaceId?: string,
  ): Promise<{ updated: number }> {
    return this.notifications.markAllRead(req.user?.id ?? "", workspaceId || undefined);
  }

  @Patch(":notificationId/read")
  @ApiOperation({ summary: "Mark one notification read (owner only)" })
  read(
    @Req() req: AuthedRequest,
    @Param("notificationId") notificationId: string,
  ): Promise<NotificationInboxItem> {
    return this.notifications.markRead(req.user?.id ?? "", notificationId);
  }

  @Get("preferences")
  @ApiOperation({ summary: "Get the caller's collaboration preferences" })
  preferences(@Req() req: AuthedRequest): Promise<CollaborationPreferenceDto> {
    return this.notifications.getPrefs(req.user?.id ?? "");
  }

  @Patch("preferences")
  @ApiOperation({ summary: "Update the caller's collaboration preferences" })
  updatePreferences(
    @Req() req: AuthedRequest,
    @Body() body: Record<string, unknown>,
  ): Promise<CollaborationPreferenceDto> {
    return this.notifications.updatePrefs(req.user?.id ?? "", body);
  }
}

import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { TeamsController } from "./teams.controller.js";
import { TeamsService } from "./teams.service.js";
import { InvitationAcceptController, InvitationsController } from "./invitations.controller.js";
import { InvitationsService } from "./invitations.service.js";
import { RealtimeController } from "./realtime.controller.js";
import { RealtimeService } from "./realtime.service.js";
import { CommentsController } from "./comments.controller.js";
import { CommentsService } from "./comments.service.js";
import { MentionsController } from "./mentions.controller.js";
import { MentionsService } from "./mentions.service.js";
import { ReviewsController } from "./reviews.controller.js";
import { ReviewsService } from "./reviews.service.js";
import { NotificationsController } from "./notifications.controller.js";
import { NotificationsService } from "./notifications.service.js";
import { ActivityController } from "./activity.controller.js";
import { ActivityService } from "./activity.service.js";
import { AssistantController, AgentWorkflowsController } from "./assistant.controller.js";
import { AssistantService } from "./assistant.service.js";
import { AgentWorkflowsService } from "./agent-workflows.service.js";
import { GuestsController, PublicShareController, SharesController } from "./shares.controller.js";
import { SharesService } from "./shares.service.js";
import { DashboardsController } from "./dashboards.controller.js";
import { DashboardsService } from "./dashboards.service.js";

// Stage 3.15.2: Collaboration domain module (teams first; invitations,
// realtime, presence, comments, and mentions register here as they land).

@Module({
  imports: [AuthModule],
  controllers: [
    TeamsController,
    InvitationsController,
    InvitationAcceptController,
    RealtimeController,
    CommentsController,
    MentionsController,
    ReviewsController,
    NotificationsController,
    ActivityController,
    AssistantController,
    AgentWorkflowsController,
    SharesController,
    GuestsController,
    PublicShareController,
    DashboardsController,
  ],
  providers: [
    TeamsService,
    InvitationsService,
    RealtimeService,
    CommentsService,
    MentionsService,
    ReviewsService,
    NotificationsService,
    ActivityService,
    AssistantService,
    AgentWorkflowsService,
    SharesService,
    DashboardsService,
  ],
  exports: [
    TeamsService,
    InvitationsService,
    RealtimeService,
    CommentsService,
    MentionsService,
    ReviewsService,
    NotificationsService,
    ActivityService,
    AssistantService,
    AgentWorkflowsService,
    SharesService,
    DashboardsService,
  ],
})
export class CollaborationModule {}

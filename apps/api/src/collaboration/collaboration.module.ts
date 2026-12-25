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
  ],
  providers: [TeamsService, InvitationsService, RealtimeService, CommentsService, MentionsService],
  exports: [TeamsService, InvitationsService, RealtimeService, CommentsService, MentionsService],
})
export class CollaborationModule {}

import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { TeamsController } from "./teams.controller.js";
import { TeamsService } from "./teams.service.js";
import { InvitationAcceptController, InvitationsController } from "./invitations.controller.js";
import { InvitationsService } from "./invitations.service.js";
import { RealtimeController } from "./realtime.controller.js";
import { RealtimeService } from "./realtime.service.js";

// Stage 3.15.2: Collaboration domain module (teams first; invitations,
// realtime, presence, comments, and mentions register here as they land).

@Module({
  imports: [AuthModule],
  controllers: [
    TeamsController,
    InvitationsController,
    InvitationAcceptController,
    RealtimeController,
  ],
  providers: [TeamsService, InvitationsService, RealtimeService],
  exports: [TeamsService, InvitationsService, RealtimeService],
})
export class CollaborationModule {}

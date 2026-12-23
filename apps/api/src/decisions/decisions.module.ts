import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { DecisionsCaptureService } from "./decisions-capture.service.js";
import { DecisionsController } from "./decisions.controller.js";
import { DecisionsService } from "./decisions.service.js";

/** Stage 3.11.2/3.11.4: Decision Intelligence domain module. */
@Module({
  imports: [AuthModule, AiModule],
  controllers: [DecisionsController],
  providers: [DecisionsService, DecisionsCaptureService],
  exports: [DecisionsService],
})
export class DecisionsModule {}

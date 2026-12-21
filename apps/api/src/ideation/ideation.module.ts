import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { IdeationAiService } from "./ideation-ai.service.js";
import { IdeationController } from "./ideation.controller.js";
import { IdeationService } from "./ideation.service.js";

@Module({
  imports: [AuthModule, AiModule],
  controllers: [IdeationController],
  providers: [IdeationService, IdeationAiService],
  exports: [IdeationService, IdeationAiService],
})
export class IdeationModule {}

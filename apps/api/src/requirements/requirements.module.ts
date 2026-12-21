import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { RequirementsAiController } from "./requirements-ai.controller.js";
import { RequirementsAiService } from "./requirements-ai.service.js";
import { RequirementsController } from "./requirements.controller.js";
import { RequirementsService } from "./requirements.service.js";

@Module({
  imports: [AuthModule, AiModule],
  controllers: [RequirementsController, RequirementsAiController],
  providers: [RequirementsService, RequirementsAiService],
  exports: [RequirementsService, RequirementsAiService],
})
export class RequirementsModule {}

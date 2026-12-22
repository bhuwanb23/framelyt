import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { RequirementsModule } from "../requirements/requirements.module.js";
import { RoadmapsAiController } from "./roadmaps-ai.controller.js";
import { RoadmapsAiService } from "./roadmaps-ai.service.js";
import { RoadmapsController } from "./roadmaps.controller.js";
import { RoadmapsCreationController } from "./roadmaps-creation.controller.js";
import { RoadmapsCreationService } from "./roadmaps-creation.service.js";
import { RoadmapsService } from "./roadmaps.service.js";

/** Stage 3.9 Roadmap Studio API module (waves A–E register more providers here). */
@Module({
  imports: [AuthModule, AiModule, RequirementsModule],
  controllers: [RoadmapsController, RoadmapsCreationController, RoadmapsAiController],
  providers: [RoadmapsService, RoadmapsCreationService, RoadmapsAiService],
  exports: [RoadmapsService, RoadmapsCreationService, RoadmapsAiService],
})
export class RoadmapsModule {}

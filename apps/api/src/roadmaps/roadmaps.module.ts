import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { RequirementsModule } from "../requirements/requirements.module.js";
import { RoadmapsAiController } from "./roadmaps-ai.controller.js";
import { RoadmapsAiService } from "./roadmaps-ai.service.js";
import { RoadmapsController } from "./roadmaps.controller.js";
import { RoadmapsCreationController } from "./roadmaps-creation.controller.js";
import { RoadmapsCreationService } from "./roadmaps-creation.service.js";
import { RoadmapsCapacityController } from "./roadmaps-capacity.controller.js";
import { RoadmapsCapacityService } from "./roadmaps-capacity.service.js";
import { RoadmapsDependenciesController } from "./roadmaps-dependencies.controller.js";
import { RoadmapsDependenciesService } from "./roadmaps-dependencies.service.js";
import { RoadmapsLinksController } from "./roadmaps-links.controller.js";
import { RoadmapsPrioritizationController } from "./roadmaps-prioritization.controller.js";
import { RoadmapsBaselinesService } from "./roadmaps-baselines.service.js";
import { RoadmapsBranchesService } from "./roadmaps-branches.service.js";
import { RoadmapsCollaborationController } from "./roadmaps-collaboration.controller.js";
import { RoadmapsCollaborationService } from "./roadmaps-collaboration.service.js";
import { RoadmapsExportController } from "./roadmaps-export.controller.js";
import { RoadmapsExportService } from "./roadmaps-export.service.js";
import { RoadmapsPublicController } from "./roadmaps-public.controller.js";
import { RoadmapsLifecycleController } from "./roadmaps-lifecycle.controller.js";
import { RoadmapsLifecycleService } from "./roadmaps-lifecycle.service.js";
import { RoadmapsImpactController } from "./roadmaps-impact.controller.js";
import { RoadmapsImpactService } from "./roadmaps-impact.service.js";
import { RoadmapsAgentAiService } from "./roadmaps-agent-ai.service.js";
import { RoadmapsAgentController } from "./roadmaps-agent.controller.js";
import { RoadmapsAgentService } from "./roadmaps-agent.service.js";
import { RoadmapsRisksController } from "./roadmaps-risks.controller.js";
import { RoadmapsRisksService } from "./roadmaps-risks.service.js";
import { RoadmapsScenariosAdoptService } from "./roadmaps-scenarios-adopt.service.js";
import { RoadmapsScenariosAiService } from "./roadmaps-scenarios-ai.service.js";
import { RoadmapsScenariosController } from "./roadmaps-scenarios.controller.js";
import { RoadmapsScenariosService } from "./roadmaps-scenarios.service.js";
import { RoadmapsSchedulingController } from "./roadmaps-scheduling.controller.js";
import { RoadmapsSchedulingService } from "./roadmaps-scheduling.service.js";
import { RoadmapsPrioritizationService } from "./roadmaps-prioritization.service.js";
import { RoadmapsLinksService } from "./roadmaps-links.service.js";
import { RoadmapsService } from "./roadmaps.service.js";

/** Stage 3.9 Roadmap Studio API module (waves A–E register more providers here). */
@Module({
  imports: [AuthModule, AiModule, RequirementsModule],
  controllers: [
    RoadmapsController,
    RoadmapsCreationController,
    RoadmapsAiController,
    RoadmapsLinksController,
    RoadmapsDependenciesController,
    RoadmapsPrioritizationController,
    RoadmapsCapacityController,
    RoadmapsSchedulingController,
    RoadmapsScenariosController,
    RoadmapsRisksController,
    RoadmapsAgentController,
    RoadmapsImpactController,
    RoadmapsLifecycleController,
    RoadmapsExportController,
    RoadmapsPublicController,
    RoadmapsCollaborationController,
  ],
  providers: [
    RoadmapsService,
    RoadmapsCreationService,
    RoadmapsAiService,
    RoadmapsLinksService,
    RoadmapsDependenciesService,
    RoadmapsPrioritizationService,
    RoadmapsCapacityService,
    RoadmapsSchedulingService,
    RoadmapsScenariosService,
    RoadmapsScenariosAdoptService,
    RoadmapsScenariosAiService,
    RoadmapsRisksService,
    RoadmapsAgentService,
    RoadmapsAgentAiService,
    RoadmapsImpactService,
    RoadmapsLifecycleService,
    RoadmapsBaselinesService,
    RoadmapsExportService,
    RoadmapsCollaborationService,
    RoadmapsBranchesService,
  ],
  exports: [RoadmapsService, RoadmapsCreationService, RoadmapsAiService, RoadmapsScenariosService],
})
export class RoadmapsModule {}

import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { DecisionsAnalysisService } from "./decisions-analysis.service.js";
import { DecisionsCaptureService } from "./decisions-capture.service.js";
import { DecisionsController } from "./decisions.controller.js";
import { DecisionsChallengeService } from "./decisions-challenge.service.js";
import { DecisionsEvidenceService } from "./decisions-evidence.service.js";
import { RelationshipsModule } from "../relationships/relationships.module.js";
import { ChangeRequestsService } from "./decisions-changes.service.js";
import { DecisionsDetectionService } from "./decisions-detection.service.js";
import { DecisionsImpactService } from "./decisions-impact.service.js";
import { DecisionsLifecycleService } from "./decisions-lifecycle.service.js";
import { DecisionsLinksService } from "./decisions-links.service.js";
import { DecisionsTradeoffService } from "./decisions-tradeoff.service.js";
import { DecisionsService } from "./decisions.service.js";

/** Stage 3.11.2/3.11.4: Decision Intelligence domain module. */
@Module({
  imports: [AuthModule, AiModule, RelationshipsModule],
  controllers: [DecisionsController],
  providers: [
    DecisionsService,
    DecisionsCaptureService,
    DecisionsAnalysisService,
    DecisionsTradeoffService,
    DecisionsEvidenceService,
    DecisionsChallengeService,
    DecisionsLinksService,
    DecisionsLifecycleService,
    ChangeRequestsService,
    DecisionsDetectionService,
    DecisionsImpactService,
  ],
  exports: [DecisionsService],
})
export class DecisionsModule {}

import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { DocumentsModule } from "../documents/documents.module.js";
import { DedupeService } from "./dedupe.service.js";
import { DependenciesController } from "./dependencies.controller.js";
import { DependenciesService } from "./dependencies.service.js";
import { BranchesService } from "./branches.service.js";
import { CollaborationController } from "./collaboration.controller.js";
import { CommentsService } from "./comments.service.js";
import { ExportController } from "./export.controller.js";
import { ExportService } from "./export.service.js";
import { GovernanceController } from "./governance.controller.js";
import { HistoryService } from "./history.service.js";
import { ImpactService } from "./impact.service.js";
import { IntelligenceController } from "./intelligence.controller.js";
import { BaselineService } from "./baseline.service.js";
import { PrioritizationService } from "./prioritization.service.js";
import { QualityService } from "./quality.service.js";
import { RequirementToolsController } from "./requirement-tools.controller.js";
import { RequirementToolsService } from "./requirement-tools.service.js";
import { RequirementsAiController } from "./requirements-ai.controller.js";
import { RequirementsAiService } from "./requirements-ai.service.js";
import { ReviewService } from "./review.service.js";
import { SavedFiltersService } from "./saved-filters.service.js";
import { RequirementsController } from "./requirements.controller.js";
import { RequirementsService } from "./requirements.service.js";
import { TraceabilityService } from "./traceability.service.js";

@Module({
  imports: [AuthModule, AiModule, DocumentsModule],
  controllers: [
    RequirementsController,
    RequirementsAiController,
    IntelligenceController,
    DependenciesController,
    RequirementToolsController,
    GovernanceController,
    ExportController,
    CollaborationController,
  ],
  providers: [
    RequirementsService,
    RequirementsAiService,
    QualityService,
    DedupeService,
    DependenciesService,
    TraceabilityService,
    PrioritizationService,
    RequirementToolsService,
    ReviewService,
    BaselineService,
    HistoryService,
    ImpactService,
    ExportService,
    CommentsService,
    BranchesService,
    SavedFiltersService,
  ],
  exports: [
    RequirementsService,
    RequirementsAiService,
    QualityService,
    DedupeService,
    DependenciesService,
    TraceabilityService,
  ],
})
export class RequirementsModule {}

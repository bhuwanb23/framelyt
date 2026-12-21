import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { ArtifactsModule } from "../artifacts/artifacts.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { CanvasModule } from "../canvas/canvas.module.js";
import { ContextModule } from "../context/context.module.js";
import { DocumentsModule } from "../documents/documents.module.js";
import { ProductBrainModule } from "../product-brain/product-brain.module.js";
import { ResearchModule } from "../research/research.module.js";
import { BranchController } from "./branch.controller.js";
import { BranchService } from "./branch.service.js";
import { ConceptController } from "./concept.controller.js";
import { ConceptService } from "./concept.service.js";
import { EvaluationController } from "./evaluation.controller.js";
import { EvaluationService } from "./evaluation.service.js";
import { CommentService } from "./comment.service.js";
import { ConversionService } from "./conversion.service.js";
import { HistoryController } from "./history.controller.js";
import { HistoryService } from "./history.service.js";
import { IdeationAiService } from "./ideation-ai.service.js";
import { IdeationController } from "./ideation.controller.js";
import { IdeationService } from "./ideation.service.js";
import { IntegrationService } from "./integration.service.js";
import { IntegrationsController } from "./integrations.controller.js";
import { UncertaintyController } from "./uncertainty.controller.js";
import { UncertaintyService } from "./uncertainty.service.js";

@Module({
  imports: [
    AuthModule,
    AiModule,
    ContextModule,
    CanvasModule,
    DocumentsModule,
    ProductBrainModule,
    ResearchModule,
    ArtifactsModule,
  ],
  controllers: [
    IdeationController,
    ConceptController,
    BranchController,
    EvaluationController,
    UncertaintyController,
    IntegrationsController,
    HistoryController,
  ],
  providers: [
    IdeationService,
    IdeationAiService,
    ConceptService,
    BranchService,
    EvaluationService,
    UncertaintyService,
    IntegrationService,
    ConversionService,
    HistoryService,
    CommentService,
  ],
  exports: [
    IdeationService,
    IdeationAiService,
    ConceptService,
    BranchService,
    EvaluationService,
    UncertaintyService,
    IntegrationService,
    ConversionService,
    HistoryService,
    CommentService,
  ],
})
export class IdeationModule {}

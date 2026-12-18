import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module.js";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { KnowledgeModule } from "../knowledge/knowledge.module.js";
import { ArtifactsModule } from "../artifacts/artifacts.module.js";
import { DocumentsModule } from "../documents/documents.module.js";
import { ProductBrainModule } from "../product-brain/product-brain.module.js";
import { ResearchAcquisitionService } from "./research-acquisition.service.js";
import { ResearchConnectorsService } from "./research-connectors.service.js";
import { ResearchEnginesService } from "./research-engines.service.js";
import { ResearchEvidenceService } from "./research-evidence.service.js";
import { ResearchRuntimeService } from "./research-runtime.service.js";
import { RelationshipsModule } from "../relationships/relationships.module.js";
import { FindingBrainService } from "./brain/finding-brain.service.js";
import { ResearchArtifactService } from "./artifacts/research-artifact.service.js";
import { ResearchArtifactsController } from "./research-artifacts.controller.js";
import { ResearchBrainController } from "./research-brain.controller.js";
import { ResearchController } from "./research.controller.js";
import { ResearchReportsController } from "./research-reports.controller.js";
import { ResearchService } from "./research.service.js";
import { ResearchReportService } from "./synthesis/report.service.js";

@Module({
  imports: [
    AuthModule,
    AiModule,
    AgentModule,
    ProductBrainModule,
    KnowledgeModule,
    DocumentsModule,
    RelationshipsModule,
    ArtifactsModule,
  ],
  controllers: [
    ResearchController,
    ResearchReportsController,
    ResearchBrainController,
    ResearchArtifactsController,
  ],
  providers: [
    ResearchService,
    ResearchConnectorsService,
    ResearchAcquisitionService,
    ResearchEvidenceService,
    ResearchRuntimeService,
    ResearchEnginesService,
    ResearchReportService,
    FindingBrainService,
    ResearchArtifactService,
  ],
  exports: [
    ResearchService,
    ResearchConnectorsService,
    ResearchAcquisitionService,
    ResearchEvidenceService,
    ResearchRuntimeService,
    ResearchEnginesService,
    ResearchReportService,
  ],
})
export class ResearchModule {}

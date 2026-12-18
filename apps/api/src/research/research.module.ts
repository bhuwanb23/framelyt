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
import { CompetitorEngineService } from "./engines/competitor-engine.service.js";
import { CriticEngineService } from "./engines/critic-engine.service.js";
import { CustomerEngineService } from "./engines/customer-engine.service.js";
import { MarketEngineService } from "./engines/market-engine.service.js";
import { OpportunityEngineService } from "./engines/opportunity-engine.service.js";
import { TechnicalEngineService } from "./engines/technical-engine.service.js";
import { VerificationEngineService } from "./engines/verification-engine.service.js";
import { ResearchEvidenceService } from "./research-evidence.service.js";
import { ResearchRuntimeService } from "./research-runtime.service.js";
import { RelationshipsModule } from "../relationships/relationships.module.js";
import { FindingBrainService } from "./brain/finding-brain.service.js";
import { ResearchArtifactService } from "./artifacts/research-artifact.service.js";
import { ResearchArtifactsController } from "./research-artifacts.controller.js";
import { ResearchMonitorScheduler } from "./monitoring/monitor-scheduler.js";
import { ResearchMonitorService } from "./monitoring/monitor.service.js";
import { ResearchBrainController } from "./research-brain.controller.js";
import { ResearchBranchCloneService } from "./branches/clone.service.js";
import { ResearchBranchesController } from "./research-branches.controller.js";
import { ResearchController } from "./research.controller.js";
import { ResearchMonitorsController } from "./research-monitors.controller.js";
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
    ResearchMonitorsController,
    ResearchBranchesController,
  ],
  providers: [
    ResearchService,
    ResearchConnectorsService,
    ResearchAcquisitionService,
    ResearchEvidenceService,
    ResearchRuntimeService,
    ResearchEnginesService,
    MarketEngineService,
    CompetitorEngineService,
    CustomerEngineService,
    OpportunityEngineService,
    TechnicalEngineService,
    VerificationEngineService,
    CriticEngineService,
    ResearchReportService,
    FindingBrainService,
    ResearchArtifactService,
    ResearchMonitorService,
    ResearchMonitorScheduler,
    ResearchBranchCloneService,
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

import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ArtifactsModule } from "../artifacts/artifacts.module.js";
import { KnowledgeModule } from "../knowledge/knowledge.module.js";
import { RelationshipsModule } from "../relationships/relationships.module.js";
import { ProductBrainModule } from "../product-brain/product-brain.module.js";
import { AgentController } from "./agent.controller.js";
import { AgentService } from "./agent.service.js";
import { ToolsService } from "./tools.service.js";
import { StagedChangesController } from "./staged-changes.controller.js";
import { StagedChangesService } from "./staged-changes.service.js";
import { ApprovalsController } from "./approvals.controller.js";
import { ApprovalsService } from "./approvals.service.js";
import { WebResearchService } from "./web-research.service.js";

@Module({
  imports: [
    AuthModule,
    AiModule,
    ArtifactsModule,
    KnowledgeModule,
    RelationshipsModule,
    ProductBrainModule,
  ],
  controllers: [AgentController, StagedChangesController, ApprovalsController],
  providers: [
    AgentService,
    ToolsService,
    StagedChangesService,
    ApprovalsService,
    WebResearchService,
  ],
  exports: [AgentService, StagedChangesService, ApprovalsService],
})
export class AgentModule {}

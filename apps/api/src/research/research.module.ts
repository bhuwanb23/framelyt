import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module.js";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ProductBrainModule } from "../product-brain/product-brain.module.js";
import { ResearchConnectorsService } from "./research-connectors.service.js";
import { ResearchController } from "./research.controller.js";
import { ResearchService } from "./research.service.js";

@Module({
  imports: [AuthModule, AiModule, AgentModule, ProductBrainModule],
  controllers: [ResearchController],
  providers: [ResearchService, ResearchConnectorsService],
  exports: [ResearchService, ResearchConnectorsService],
})
export class ResearchModule {}

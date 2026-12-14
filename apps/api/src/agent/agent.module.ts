import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ArtifactsModule } from "../artifacts/artifacts.module.js";
import { KnowledgeModule } from "../knowledge/knowledge.module.js";
import { AgentController } from "./agent.controller.js";
import { AgentService } from "./agent.service.js";
import { ToolsService } from "./tools.service.js";

@Module({
  imports: [AuthModule, ArtifactsModule, KnowledgeModule],
  controllers: [AgentController],
  providers: [AgentService, ToolsService],
  exports: [AgentService],
})
export class AgentModule {}

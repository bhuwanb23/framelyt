import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { KnowledgeModule } from "../knowledge/knowledge.module.js";
import { ContextController } from "./context.controller.js";
import { ContextService } from "./context.service.js";

@Module({
  imports: [AuthModule, KnowledgeModule],
  controllers: [ContextController],
  providers: [ContextService],
  exports: [ContextService],
})
export class ContextModule {}

import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { ExecutionAgentService } from "./execution-agent.service.js";
import { TasksController } from "./tasks.controller.js";
import { TasksService } from "./tasks.service.js";

@Module({
  imports: [AiModule],
  controllers: [TasksController],
  providers: [TasksService, ExecutionAgentService],
  exports: [TasksService],
})
export class TasksModule {}

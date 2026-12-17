import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { AiModule } from "../ai/ai.module.js";
import { ContextModule } from "../context/context.module.js";
import { AgentModule } from "../agent/agent.module.js";
import { ChatController } from "./chat.controller.js";
import { ChatService } from "./chat.service.js";
import { ConversationMemoryService } from "./conversation-memory.service.js";

@Module({
  imports: [AuthModule, ContextModule, AiModule, AgentModule],
  controllers: [ChatController],
  providers: [ChatService, ConversationMemoryService],
  exports: [ChatService],
})
export class ChatModule {}

import { Body, Controller, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  sendChatRequestSchema,
  type SendChatRequestInput,
  type SendChatResponse,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ChatService } from "./chat.service.js";

@ApiTags("chat")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ChatController {
  constructor(@Inject(ChatService) private readonly chat: ChatService) {}

  @Post("projects/:id/chat")
  @ApiOperation({ summary: "Send a chat message. ASK mode in 3.2.1 (member+) " })
  send(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(sendChatRequestSchema)) body: SendChatRequestInput,
  ): Promise<SendChatResponse> {
    return this.chat.send(req.user?.id ?? "", id, body);
  }
}

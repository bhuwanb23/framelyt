import { Body, Controller, Get, Post, UseGuards, Inject } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  generateRequestSchema,
  type GenerateRequest,
  type GenerateResponse,
  type ModelsResponse,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { AuthGuard } from "../auth/auth.guard";
import { AiGatewayService } from "./ai.service";

@ApiTags("ai")
@ApiBearerAuth()
@Controller("ai")
@UseGuards(AuthGuard)
export class AiController {
  constructor(@Inject(AiGatewayService) private readonly ai: AiGatewayService) {}

  @Get("models")
  @ApiOperation({ summary: "List models from configured providers" })
  models(): Promise<ModelsResponse> {
    return this.ai.listModels();
  }

  @Post("generate")
  @ApiOperation({ summary: "Generate text through the active AI provider" })
  generate(
    @Body(new ZodValidationPipe(generateRequestSchema)) body: GenerateRequest,
  ): Promise<GenerateResponse> {
    return this.ai.generate(body);
  }
}

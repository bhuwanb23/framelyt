import { Module } from "@nestjs/common";
import { AiController } from "./ai.controller";
import { AiGatewayService } from "./ai.service";

@Module({ controllers: [AiController], providers: [AiGatewayService] })
export class AiModule {}

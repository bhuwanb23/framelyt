import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { DecisionsController } from "./decisions.controller.js";
import { DecisionsService } from "./decisions.service.js";

/** Stage 3.11.2: Decision Intelligence domain module. */
@Module({
  imports: [AuthModule],
  controllers: [DecisionsController],
  providers: [DecisionsService],
  exports: [DecisionsService],
})
export class DecisionsModule {}

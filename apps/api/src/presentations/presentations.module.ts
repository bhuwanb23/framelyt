import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { PresentationsController } from "./presentations.controller.js";
import { PresentationsService } from "./presentations.service.js";

/**
 * Stage 3.13: AI Presentation Studio module.
 * Wave 2 lands the hybrid data model + CRUD; narrative/generation/
 * editing/evidence services join in Waves 8–12.
 */
@Module({
  imports: [AuthModule],
  controllers: [PresentationsController],
  providers: [PresentationsService],
  exports: [PresentationsService],
})
export class PresentationsModule {}

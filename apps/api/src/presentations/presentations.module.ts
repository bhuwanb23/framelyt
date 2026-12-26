import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { PresentationsController } from "./presentations.controller.js";
import { PresentationsEditingService } from "./presentations-editing.service.js";
import { PresentationsGenerationService } from "./presentations-generation.service.js";
import { PresentationsNarrativeService } from "./presentations-narrative.service.js";
import { PresentationsService } from "./presentations.service.js";
import { PresentationsVisualsService } from "./presentations-visuals.service.js";

/**
 * Stage 3.13: AI Presentation Studio module.
 * Wave 2 lands the hybrid data model + CRUD; narrative/generation/
 * editing/evidence services join in Waves 8–12.
 */
@Module({
  imports: [AuthModule, AiModule],
  controllers: [PresentationsController],
  providers: [
    PresentationsService,
    PresentationsNarrativeService,
    PresentationsGenerationService,
    PresentationsEditingService,
    PresentationsVisualsService,
  ],
  exports: [
    PresentationsService,
    PresentationsNarrativeService,
    PresentationsGenerationService,
    PresentationsEditingService,
    PresentationsVisualsService,
  ],
})
export class PresentationsModule {}

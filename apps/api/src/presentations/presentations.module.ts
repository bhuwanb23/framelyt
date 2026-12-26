import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { PresentationsController } from "./presentations.controller.js";
import { PresentationsEditingService } from "./presentations-editing.service.js";
import { PresentationsGenerationService } from "./presentations-generation.service.js";
import { PresentationsNarrativeService } from "./presentations-narrative.service.js";
import { PresentationsService } from "./presentations.service.js";
import { PresentationsVisualsService } from "./presentations-visuals.service.js";
import { PresentationsEvidenceService } from "./presentations-evidence.service.js";
import { PresentationsConversionService } from "./presentations-conversion.service.js";
import { PresentationsSourceService } from "./presentations-source.service.js";
import { PresentationsNotesService } from "./presentations-notes.service.js";
import { PresentationsQualityService } from "./presentations-quality.service.js";
import { PresentationsLivingService } from "./presentations-living.service.js";
import { PresentationsVersionsService } from "./presentations-versions.service.js";
import { PresentationsCommentsService } from "./presentations-comments.service.js";
import { PresentationsExportService } from "./presentations-export.service.js";
import { PresentationsSharingService } from "./presentations-sharing.service.js";
import { PresentationsPublicController } from "./presentations-public.controller.js";

/**
 * Stage 3.13: AI Presentation Studio module.
 * Wave 2 lands the hybrid data model + CRUD; narrative/generation/
 * editing/evidence services join in Waves 8–12.
 */
@Module({
  imports: [AuthModule, AiModule],
  controllers: [PresentationsController, PresentationsPublicController],
  providers: [
    PresentationsService,
    PresentationsNarrativeService,
    PresentationsGenerationService,
    PresentationsEditingService,
    PresentationsVisualsService,
    PresentationsEvidenceService,
    PresentationsConversionService,
    PresentationsSourceService,
    PresentationsNotesService,
    PresentationsQualityService,
    PresentationsLivingService,
    PresentationsVersionsService,
    PresentationsCommentsService,
    PresentationsExportService,
    PresentationsSharingService,
  ],
  exports: [
    PresentationsService,
    PresentationsNarrativeService,
    PresentationsGenerationService,
    PresentationsEditingService,
    PresentationsVisualsService,
    PresentationsEvidenceService,
    PresentationsConversionService,
    PresentationsSourceService,
    PresentationsNotesService,
    PresentationsQualityService,
    PresentationsLivingService,
    PresentationsVersionsService,
    PresentationsCommentsService,
    PresentationsExportService,
    PresentationsSharingService,
  ],
})
export class PresentationsModule {}

import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { AiModule } from "../ai/ai.module.js";
import { ContextModule } from "../context/context.module.js";
import { DocumentsModule } from "../documents/documents.module.js";
import { CanvasController } from "./canvas.controller.js";
import { CanvasLifecycleController } from "./canvas-lifecycle.controller.js";
import { CanvasService } from "./canvas.service.js";
import { CanvasAiService } from "./canvas-ai.service.js";
import { CanvasBrainService } from "./canvas-brain.service.js";
import { CanvasConversionService } from "./canvas-conversion.service.js";
import { CanvasHistoryService } from "./canvas-history.service.js";
import { CanvasCommentsService } from "./canvas-comments.service.js";
import { CanvasCritiqueService } from "./canvas-critique.service.js";
import { CanvasExportService } from "./canvas-export.service.js";

/**
 * 3.6.2: Canvas Studio domain module. Persistence rides the Artifact
 * Engine tables (Artifact + ArtifactRevision); this module owns the
 * Canvas metadata row, document validation, and revision saves.
 * 3.6.8–3.6.14 add AI generation/editing (CanvasAiService), Product
 * Brain link resolution (CanvasBrainService), and bidirectional
 * conversion (CanvasConversionService) — all preview-first, all
 * persisting only through the validated revision/document paths.
 */
@Module({
  imports: [AuthModule, AiModule, ContextModule, DocumentsModule],
  controllers: [CanvasController, CanvasLifecycleController],
  providers: [
    CanvasService,
    CanvasAiService,
    CanvasBrainService,
    CanvasConversionService,
    CanvasHistoryService,
    CanvasCommentsService,
    CanvasCritiqueService,
    CanvasExportService,
  ],
  exports: [CanvasService],
})
export class CanvasModule {}

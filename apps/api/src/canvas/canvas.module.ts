import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { CanvasController } from "./canvas.controller.js";
import { CanvasService } from "./canvas.service.js";

/**
 * 3.6.2: Canvas Studio domain module. Persistence rides the Artifact
 * Engine tables (Artifact + ArtifactRevision); this module owns the
 * Canvas metadata row, document validation, and revision saves.
 */
@Module({
  imports: [AuthModule],
  controllers: [CanvasController],
  providers: [CanvasService],
  exports: [CanvasService],
})
export class CanvasModule {}

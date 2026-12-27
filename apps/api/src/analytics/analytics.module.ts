import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { AiModule } from "../ai/ai.module.js";
import { DocumentsModule } from "../documents/documents.module.js";
import { PresentationsModule } from "../presentations/presentations.module.js";
import { TasksModule } from "../tasks/tasks.module.js";
import { CollaborationModule } from "../collaboration/collaboration.module.js";
import { AnalyticsController } from "./analytics.controller.js";
import { AnalyticsService } from "./analytics.service.js";

/**
 * Stage 3.14: Product Analytics module. Wave 1 lands the
 * foundation (metrics, measurements, data sources); import,
 * connector, quality, calculation, query, dashboard, funnel,
 * and retention services join in Waves 3.14.5–3.14.12.
 * 3.14.21 cross-studio reports reuse Documents/Presentations/
 * Tasks creation services (drafts only, lineage preserved).
 */
@Module({
  imports: [
    AuthModule,
    AiModule,
    DocumentsModule,
    PresentationsModule,
    TasksModule,
    CollaborationModule,
  ],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}

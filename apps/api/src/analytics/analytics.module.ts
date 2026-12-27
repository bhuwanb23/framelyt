import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { AiModule } from "../ai/ai.module.js";
import { AnalyticsController } from "./analytics.controller.js";
import { AnalyticsService } from "./analytics.service.js";

/**
 * Stage 3.14: Product Analytics module. Wave 1 lands the
 * foundation (metrics, measurements, data sources); import,
 * connector, quality, calculation, query, dashboard, funnel,
 * and retention services join in Waves 3.14.5–3.14.12.
 */
@Module({
  imports: [AuthModule, AiModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}

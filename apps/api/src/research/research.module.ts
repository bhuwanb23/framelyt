import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ProductBrainModule } from "../product-brain/product-brain.module.js";
import { ResearchController } from "./research.controller.js";
import { ResearchService } from "./research.service.js";

@Module({
  imports: [AuthModule, ProductBrainModule],
  controllers: [ResearchController],
  providers: [ResearchService],
  exports: [ResearchService],
})
export class ResearchModule {}

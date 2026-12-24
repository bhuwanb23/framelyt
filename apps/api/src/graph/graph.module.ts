import { Module } from "@nestjs/common";
import { GraphController } from "./graph.controller.js";
import { GraphProjectionService } from "./graph-projection.service.js";
import { GraphQueryService } from "./graph-query.service.js";
import { AiModule } from "../ai/ai.module.js";
import { RelationshipsModule } from "../relationships/relationships.module.js";
import { ProductBrainModule } from "../product-brain/product-brain.module.js";
import { GraphProposalsService } from "./graph-proposals.service.js";
import { GraphHistoryService } from "./graph-history.service.js";

@Module({
  imports: [AiModule, RelationshipsModule, ProductBrainModule],
  controllers: [GraphController],
  providers: [
    GraphProjectionService,
    GraphQueryService,
    GraphProposalsService,
    GraphHistoryService,
  ],
  exports: [GraphProjectionService, GraphQueryService],
})
export class GraphModule {}

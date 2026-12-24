import { Module } from "@nestjs/common";
import { GraphController } from "./graph.controller.js";
import { GraphProjectionService } from "./graph-projection.service.js";
import { GraphQueryService } from "./graph-query.service.js";
import { AiModule } from "../ai/ai.module.js";
import { RelationshipsModule } from "../relationships/relationships.module.js";

@Module({
  imports: [AiModule, RelationshipsModule],
  controllers: [GraphController],
  providers: [GraphProjectionService, GraphQueryService],
  exports: [GraphProjectionService, GraphQueryService],
})
export class GraphModule {}

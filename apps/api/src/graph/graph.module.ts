import { Module } from "@nestjs/common";
import { GraphController } from "./graph.controller.js";
import { GraphProjectionService } from "./graph-projection.service.js";
import { GraphQueryService } from "./graph-query.service.js";

@Module({
  controllers: [GraphController],
  providers: [GraphProjectionService, GraphQueryService],
  exports: [GraphProjectionService, GraphQueryService],
})
export class GraphModule {}

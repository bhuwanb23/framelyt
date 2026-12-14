import { Global, Module } from "@nestjs/common";
import { ChangesController } from "./changes.controller.js";
import { ChangesService } from "./changes.service.js";
import { ImpactService } from "./impact.service.js";

/** Global so entity, artifact and relationship services can record changes without cycles. */
@Global()
@Module({
  controllers: [ChangesController],
  providers: [ChangesService, ImpactService],
  exports: [ChangesService, ImpactService],
})
export class ChangesModule {}

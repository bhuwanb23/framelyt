import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ArtifactsModule } from "../artifacts/artifacts.module.js";
import { DocumentsController } from "./documents.controller.js";
import { DocumentsService } from "./documents.service.js";
import { TemplatesController } from "./templates.controller.js";
import { TemplatesService } from "./templates.service.js";

@Module({
  imports: [AuthModule, ArtifactsModule],
  controllers: [DocumentsController, TemplatesController],
  providers: [DocumentsService, TemplatesService],
  exports: [DocumentsService, TemplatesService],
})
export class DocumentsModule {}

import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ArtifactsModule } from "../artifacts/artifacts.module.js";
import { DocumentsController } from "./documents.controller.js";
import { DocumentsService } from "./documents.service.js";

@Module({
  imports: [AuthModule, ArtifactsModule],
  controllers: [DocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}

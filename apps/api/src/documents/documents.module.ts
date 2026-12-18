import { Module, forwardRef } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module.js";
import { AiModule } from "../ai/ai.module.js";
import { ArtifactsModule } from "../artifacts/artifacts.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ContextModule } from "../context/context.module.js";
import { KnowledgeModule } from "../knowledge/knowledge.module.js";
import { DocumentCommentsService } from "./document-comments.service.js";
import { DocumentEditService } from "./document-edit.service.js";
import { DocumentExportService } from "./document-export.service.js";
import { DocumentGenerationService } from "./document-generation.service.js";
import { DocumentsController } from "./documents.controller.js";
import { DocumentsService } from "./documents.service.js";
import { QualityService } from "./quality.service.js";
import { TemplatesController } from "./templates.controller.js";
import { TemplatesService } from "./templates.service.js";

@Module({
  imports: [
    AuthModule,
    ArtifactsModule,
    AiModule,
    ContextModule,
    KnowledgeModule,
    forwardRef(() => AgentModule),
  ],
  controllers: [DocumentsController, TemplatesController],
  providers: [
    DocumentsService,
    TemplatesService,
    DocumentGenerationService,
    DocumentEditService,
    QualityService,
    DocumentCommentsService,
    DocumentExportService,
  ],
  exports: [
    DocumentsService,
    TemplatesService,
    DocumentGenerationService,
    DocumentEditService,
    QualityService,
    DocumentCommentsService,
    DocumentExportService,
  ],
})
export class DocumentsModule {}

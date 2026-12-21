import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ContextModule } from "../context/context.module.js";
import { BranchController } from "./branch.controller.js";
import { BranchService } from "./branch.service.js";
import { ConceptController } from "./concept.controller.js";
import { ConceptService } from "./concept.service.js";
import { EvaluationController } from "./evaluation.controller.js";
import { EvaluationService } from "./evaluation.service.js";
import { IdeationAiService } from "./ideation-ai.service.js";
import { IdeationController } from "./ideation.controller.js";
import { IdeationService } from "./ideation.service.js";
import { UncertaintyController } from "./uncertainty.controller.js";
import { UncertaintyService } from "./uncertainty.service.js";

@Module({
  imports: [AuthModule, AiModule, ContextModule],
  controllers: [
    IdeationController,
    ConceptController,
    BranchController,
    EvaluationController,
    UncertaintyController,
  ],
  providers: [
    IdeationService,
    IdeationAiService,
    ConceptService,
    BranchService,
    EvaluationService,
    UncertaintyService,
  ],
  exports: [
    IdeationService,
    IdeationAiService,
    ConceptService,
    BranchService,
    EvaluationService,
    UncertaintyService,
  ],
})
export class IdeationModule {}

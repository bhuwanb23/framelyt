import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { parseServerEnv } from "@onesource/config";
import { HealthModule } from "./health/health.module";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { WorkspacesModule } from "./workspaces/workspaces.module";
import { ProjectsModule } from "./projects/projects.module";
import { AiModule } from "./ai/ai.module";
import { JobsModule } from "./jobs/jobs.module";
import { AuthorizationModule } from "./common/authorization.module";
import { ProductBrainModule } from "./product-brain/product-brain.module.js";
import { ArtifactsModule } from "./artifacts/artifacts.module.js";
import { KnowledgeModule } from "./knowledge/knowledge.module.js";
import { ContextModule } from "./context/context.module.js";
import { AgentModule } from "./agent/agent.module.js";
import { EventsModule } from "./events/events.module.js";
import { RelationshipsModule } from "./relationships/relationships.module.js";
import { ChangesModule } from "./changes/changes.module.js";
import { ChatModule } from "./chat/chat.module.js";
import { DocumentsModule } from "./documents/documents.module.js";
import { ResearchModule } from "./research/research.module.js";
import { CanvasModule } from "./canvas/canvas.module.js";
import { IdeationModule } from "./ideation/ideation.module.js";
import { TasksModule } from "./tasks/tasks.module.js";
import { RequirementsModule } from "./requirements/requirements.module.js";
import { DecisionsModule } from "./decisions/decisions.module.js";
import { GraphModule } from "./graph/graph.module.js";
import { RoadmapsModule } from "./roadmaps/roadmaps.module.js";
import { PresentationsModule } from "./presentations/presentations.module.js";
import { CollaborationModule } from "./collaboration/collaboration.module.js";
import { AnalyticsModule } from "./analytics/analytics.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: (env) => parseServerEnv(env) }),
    AuthorizationModule,
    HealthModule,
    AuthModule,
    UsersModule,
    WorkspacesModule,
    ProjectsModule,
    AiModule,
    JobsModule,
    ProductBrainModule,
    ArtifactsModule,
    KnowledgeModule,
    ContextModule,
    AgentModule,
    EventsModule,
    RelationshipsModule,
    ChangesModule,
    ChatModule,
    DocumentsModule,
    ResearchModule,
    CanvasModule,
    IdeationModule,
    TasksModule,
    RequirementsModule,
    GraphModule,
    RoadmapsModule,
    DecisionsModule,
    PresentationsModule,
    CollaborationModule,
    AnalyticsModule,
  ],
})
export class AppModule {}

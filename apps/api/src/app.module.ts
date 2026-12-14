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

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: (env) => parseServerEnv(env) }),
    HealthModule,
    AuthModule,
    UsersModule,
    WorkspacesModule,
    ProjectsModule,
    AiModule,
    JobsModule,
  ],
})
export class AppModule {}

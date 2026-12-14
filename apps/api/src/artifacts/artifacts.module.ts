import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ArtifactsController } from "./artifacts.controller.js";
import { ArtifactsService } from "./artifacts.service.js";
import { artifactStoreProvider } from "./artifacts.store.js";

@Module({
  imports: [AuthModule],
  controllers: [ArtifactsController],
  providers: [ArtifactsService, artifactStoreProvider()],
  exports: [ArtifactsService],
})
export class ArtifactsModule {}

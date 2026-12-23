import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { TasksModule } from "../tasks/tasks.module.js";
import { ProductBrainController } from "./product-brain.controller.js";
import { ProductBrainService } from "./product-brain.service.js";
import { productBrainRepositoryProvider } from "./product-brain.repository.js";

@Module({
  imports: [AuthModule, TasksModule],
  controllers: [ProductBrainController],
  providers: [ProductBrainService, productBrainRepositoryProvider()],
  exports: [ProductBrainService],
})
export class ProductBrainModule {}

import { Global, Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuditController } from "./audit.controller.js";
import { AuditService } from "./audit.service.js";
import { AuthorizationService } from "./authorization.service";

@Global()
@Module({
  imports: [AuthModule],
  controllers: [AuditController],
  providers: [AuthorizationService, AuditService],
  exports: [AuthorizationService, AuditService],
})
export class AuthorizationModule {}

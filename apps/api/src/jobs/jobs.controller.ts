import { Body, Controller, Get, Param, Post, Req, UseGuards, Inject } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  diagnosticFailInputSchema,
  diagnosticPingInputSchema,
  type DiagnosticFailInput,
  type DiagnosticPingInput,
  type JobRecord,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard";
import { JobsService } from "./jobs.service";

@ApiTags("jobs")
@ApiBearerAuth()
@Controller("jobs")
@UseGuards(AuthGuard)
export class JobsController {
  constructor(@Inject(JobsService) private readonly jobs: JobsService) {}

  @Post("diagnostic")
  @ApiOperation({ summary: "Submit a harmless ping job" })
  ping(
    @Req() req: AuthedRequest,
    @Body(new ZodValidationPipe(diagnosticPingInputSchema)) body: DiagnosticPingInput,
  ): Promise<JobRecord> {
    return this.jobs.submit(req.user?.id ?? "", "diagnostic.ping", body, body.idempotencyKey);
  }

  @Post("diagnostic-fail")
  @ApiOperation({ summary: "Submit a job that fails, to prove retries" })
  fail(
    @Req() req: AuthedRequest,
    @Body(new ZodValidationPipe(diagnosticFailInputSchema)) body: DiagnosticFailInput,
  ): Promise<JobRecord> {
    return this.jobs.submit(req.user?.id ?? "", "diagnostic.fail", body, body.idempotencyKey);
  }

  @Get()
  @ApiOperation({ summary: "List my jobs" })
  list(@Req() req: AuthedRequest): Promise<JobRecord[]> {
    return this.jobs.listForUser(req.user?.id ?? "");
  }

  @Get(":id")
  @ApiOperation({ summary: "Get one of my jobs" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<JobRecord> {
    return this.jobs.getForUser(req.user?.id ?? "", id);
  }
}

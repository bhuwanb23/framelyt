import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import { ZodError } from "zod";
import { classifyError, currentRequestId, getLogger } from "@onesource/observability";
import type { ErrorCategory } from "@onesource/shared";

/** Standard error shape: { error: { code, message, category?, details? }, requestId?, path, timestamp }. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest<{ url: string }>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = "INTERNAL_ERROR";
    let message = "Internal server error";
    let details: unknown;

    const isZod =
      exception instanceof ZodError ||
      (exception instanceof Error && exception.name === "ZodError");
    if (isZod) {
      status = HttpStatus.BAD_REQUEST;
      code = "VALIDATION_ERROR";
      message = "Request validation failed";
      details = (exception as { issues?: unknown }).issues;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = status >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR";
      const res = exception.getResponse();
      message =
        typeof res === "string"
          ? res
          : ((res as { message?: string }).message ?? exception.message);
      // 3.2.13: stable domain codes (AI_MODEL_INCOMPATIBLE, AI_PROVIDER_*)
      // ride through HttpException response objects when provided.
      if (typeof res === "object" && typeof (res as { code?: unknown }).code === "string") {
        code = (res as { code: string }).code;
      }
      // 3.15.10: structured details (e.g. VERSION_CONFLICT body) ride
      // through HttpException response objects into error.details.
      if (
        typeof res === "object" &&
        res !== null &&
        (res as { details?: unknown }).details !== undefined
      ) {
        details = (res as { details?: unknown }).details;
      }
    } else if (
      exception instanceof Error &&
      (exception.name === "PayloadTooLargeError" ||
        (exception as { type?: string }).type === "entity.too.large" ||
        (exception as { status?: number }).status === 413)
    ) {
      // Stage 2 final check: body-parser rejects oversize bodies before
      // routing. Map that to 413, not 500.
      status = HttpStatus.PAYLOAD_TOO_LARGE;
      code = "PAYLOAD_TOO_LARGE";
      message = "Request body is too large";
    }

    const category: ErrorCategory = classifyError(exception);
    const requestId = currentRequestId();
    if (status >= 500) {
      const detail =
        exception instanceof Error ? `${exception.name}: ${exception.message}` : String(exception);
      getLogger("framelyt-api").error(
        { category, code, requestId, path: request.url, detail },
        message,
      );
    }
    response.status(status).json({
      error: { code, message, category, ...(details !== undefined ? { details } : {}) },
      ...(requestId ? { requestId } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}

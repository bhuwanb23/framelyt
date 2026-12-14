import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import { ZodError } from "zod";

/** Standard error shape for every API failure: { error: { code, message, details? }, path, timestamp }. */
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

    if (exception instanceof ZodError) {
      status = HttpStatus.BAD_REQUEST;
      code = "VALIDATION_ERROR";
      message = "Request validation failed";
      details = exception.issues;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = status >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR";
      const res = exception.getResponse();
      message =
        typeof res === "string"
          ? res
          : ((res as { message?: string }).message ?? exception.message);
    }
    response.status(status).json({
      error: { code, message, ...(details !== undefined ? { details } : {}) },
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}

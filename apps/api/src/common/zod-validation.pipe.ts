import { PipeTransform } from "@nestjs/common";
import { ZodType } from "zod";

/** Validates a request body against a Zod schema. ZodError becomes VALIDATION_ERROR via the exception filter. */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}
  transform(value: unknown): T {
    return this.schema.parse(value);
  }
}

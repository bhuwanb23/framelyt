import { z } from "zod";

// Base value schemas. Kept in their own file so submodules never read half-built values.
export const idSchema = z.string().min(1);
export type Id = z.infer<typeof idSchema>;

/** ISO-8601 UTC timestamp string, e.g. 2026-12-14T07:00:00.000Z */
export const timestampSchema = z.string().datetime({ offset: true });
export type Timestamp = z.infer<typeof timestampSchema>;

import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

import {
  researchCapabilitySchema,
  researchDepthSchema,
  researchLimitsSchema,
  researchPlanDtoSchema,
  researchSessionStatusSchema,
} from "./core.js";
import { researchSourceSchema } from "./source.js";
import { researchFindingSchema } from "./finding.js";

export const researchSessionDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  projectId: idSchema,
  // 3.5.20: parent session when this session is a lean branch clone.
  parentSessionId: idSchema.nullable(),
  title: z.string().min(1),
  question: z.string().min(1),
  capability: researchCapabilitySchema,
  depth: researchDepthSchema,
  scope: z.string().nullable(),
  geographicScope: z.string().nullable(),
  industryScope: z.string().nullable(),
  timeScope: z.string().nullable(),
  status: researchSessionStatusSchema,
  limits: researchLimitsSchema,
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ResearchSessionDto = z.infer<typeof researchSessionDtoSchema>;

/** GET /research/:id: session plus its latest plan and row counts. */
export const researchSessionDetailSchema = researchSessionDtoSchema.extend({
  latestPlan: researchPlanDtoSchema.nullable(),
  counts: z.object({
    sources: z.number().int().min(0),
    findings: z.number().int().min(0),
    runs: z.number().int().min(0),
  }),
});
export type ResearchSessionDetail = z.infer<typeof researchSessionDetailSchema>;

export const researchRunStatusSchema = z.enum([
  "QUEUED",
  "RUNNING",
  "PAUSED",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
]);
export type ResearchRunStatus = z.infer<typeof researchRunStatusSchema>;

export const researchRunDtoSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  status: researchRunStatusSchema,
  limits: researchLimitsSchema,
  // 3.5.8 runtime: why the run stopped (null while queued/running/paused).
  stopReason: z
    .enum([
      "COVERAGE_SATISFIED",
      "BUDGET_EXHAUSTED",
      "TIME_EXHAUSTED",
      "USER_CANCELLED",
      "TOOLS_UNAVAILABLE",
      "STEP_LIMIT",
      "SOURCE_LIMIT",
      "FAILED",
    ])
    .nullable(),
  stepCount: z.number().int().min(0),
  startedAt: timestampSchema.nullable(),
  completedAt: timestampSchema.nullable(),
  createdBy: idSchema,
  createdAt: timestampSchema,
});
export type ResearchRunDto = z.infer<typeof researchRunDtoSchema>;
export type ResearchStopReason = NonNullable<ResearchRunDto["stopReason"]>;

import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

import { researchSessionStatusSchema } from "./core.js";
import type { ResearchSessionStatus, ResearchLimits } from "./core.js";

/**
 * Actor context required on every ResearchService call. The service checks
 * project access first (outsider 404, viewer 403 on writes), like all others.
 */
export interface ResearchActorContext {
  userId: string;
  projectId: string;
}

export interface ResearchExecutionOptions {
  /** May lower the session limits, never raise them past the contract caps. */
  limits?: Partial<ResearchLimits>;
}

/**
 * 3.5.1.2 service contract. Implementation delegates to existing services;
 * no parallel agent runtime is built.
 * - create -> ResearchSession row (3.5.3)
 * - plan -> baseline plan now; AI planning engine arrives in 3.5.4
 * - execute -> Agent Runtime run from an APPROVED plan (3.5.8)
 * - getSources / getFindings -> stored rows (3.5.3/3.5.7)
 * - generateReport -> Document Studio via DocumentsService (3.5.16/3.5.18)
 * - cancel -> AgentService.cancelRun with run limits respected
 */

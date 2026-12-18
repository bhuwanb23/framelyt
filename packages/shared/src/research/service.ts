import type { ResearchActorContext, ResearchExecutionOptions } from "./actor.js";
import type { CreateResearchInput, ResearchPlan } from "./core.js";
import type { ResearchFinding } from "./finding.js";
import type { ResearchRunDto, ResearchSessionDto } from "./session.js";
import type { ResearchSource } from "./source.js";

export interface ResearchService {
  create(context: ResearchActorContext, input: CreateResearchInput): Promise<ResearchSessionDto>;
  plan(context: ResearchActorContext, sessionId: string): Promise<ResearchPlan>;
  execute(
    context: ResearchActorContext,
    sessionId: string,
    options?: ResearchExecutionOptions,
  ): Promise<ResearchRunDto>;
  getSources(context: ResearchActorContext, sessionId: string): Promise<ResearchSource[]>;
  getFindings(context: ResearchActorContext, sessionId: string): Promise<ResearchFinding[]>;
  generateReport(context: ResearchActorContext, sessionId: string): Promise<{ documentId: string }>;
  cancel(context: ResearchActorContext, runId: string): Promise<ResearchRunDto>;
}

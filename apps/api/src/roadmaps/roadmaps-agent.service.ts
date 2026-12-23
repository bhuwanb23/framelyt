import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  roadmapAgentAddItemInputSchema,
  roadmapAgentAnalyzeDependenciesInputSchema,
  roadmapAgentAnalyzeRisksInputSchema,
  roadmapAgentCalculateScheduleInputSchema,
  roadmapAgentCompareScenariosInputSchema,
  roadmapAgentCompareScenariosOutputSchema,
  roadmapAgentCreateDraftInputSchema,
  roadmapAgentProposeUpdateInputSchema,
  roadmapAgentProposeUpdateOutputSchema,
  roadmapAgentReadInputSchema,
  roadmapAgentRequestReviewInputSchema,
  roadmapAgentRequestReviewOutputSchema,
  roadmapAgentSimulateInputSchema,
  type RoadmapAgentProposeUpdateOutput,
  type RoadmapAgentRunInput,
  type RoadmapAgentRunOutput,
  type RoadmapAgentTool,
} from "@onesource/shared";
import { RoadmapsDependenciesService } from "./roadmaps-dependencies.service.js";
import { RoadmapsRisksService } from "./roadmaps-risks.service.js";
import { RoadmapsScenariosService } from "./roadmaps-scenarios.service.js";
import { RoadmapsSchedulingService } from "./roadmaps-scheduling.service.js";
import { workingDaysBetweenIso } from "./roadmaps-schedule-engine.js";
import { RoadmapsService } from "./roadmaps.service.js";

/**
 * Stage 3.9.15 agent operations: a fixed tool registry over the
 * existing roadmap services, always executed as the caller (same
 * permission checks as the REST surface). `roadmap.propose_update`
 * is the safety gate from the blueprint acceptance criteria — it
 * computes a field-level diff against canonical items and writes
 * nothing, so agents can draft changes without silently altering
 * approved plans.
 */

interface ToolSchema<T> {
  safeParse(data: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: Array<{ path: Array<string | number>; message: string }> };
      };
}

function parseToolInput<T>(tool: string, schema: ToolSchema<T>, input: unknown): T {
  const parsed = schema.safeParse(input ?? {});
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    throw new BadRequestException(`Invalid input for tool ${tool}: ${detail}`);
  }
  return parsed.data;
}

async function writeAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity: "roadmap",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

const toTimestamp = (isoDate: string): string =>
  isoDate.includes("T") ? isoDate : `${isoDate}T00:00:00.000Z`;

@Injectable()
export class RoadmapsAgentService {
  constructor(
    @Inject(RoadmapsService) private readonly roadmaps: RoadmapsService,
    @Inject(RoadmapsDependenciesService) private readonly dependencies: RoadmapsDependenciesService,
    @Inject(RoadmapsSchedulingService) private readonly scheduling: RoadmapsSchedulingService,
    @Inject(RoadmapsScenariosService) private readonly scenarios: RoadmapsScenariosService,
    @Inject(RoadmapsRisksService) private readonly risks: RoadmapsRisksService,
  ) {}

  async run(
    userId: string,
    roadmapId: string,
    input: RoadmapAgentRunInput,
  ): Promise<RoadmapAgentRunOutput> {
    const tool: RoadmapAgentTool = input.tool;
    const raw: unknown = input.input ?? {};
    let result: unknown;

    switch (tool) {
      case "roadmap.read": {
        const parsed = parseToolInput(tool, roadmapAgentReadInputSchema, raw);
        const roadmap = await this.roadmaps.getRoadmap(userId, roadmapId);
        result =
          parsed.includeItems === false
            ? roadmap
            : { roadmap, items: await this.roadmaps.listRoadmapItems(userId, roadmapId) };
        break;
      }
      case "roadmap.create_draft": {
        const parsed = parseToolInput(tool, roadmapAgentCreateDraftInputSchema, raw);
        const roadmap = await this.roadmaps.getRoadmap(userId, roadmapId);
        result = await this.roadmaps.createRoadmap(userId, roadmap.projectId, {
          title: parsed.title,
          description: parsed.description,
        });
        break;
      }
      case "roadmap.add_item": {
        const parsed = parseToolInput(tool, roadmapAgentAddItemInputSchema, raw);
        result = await this.roadmaps.createRoadmapItem(userId, {
          roadmapId,
          title: parsed.title,
          itemType: parsed.itemType,
          parentId: parsed.parentId ?? undefined,
          estimateValue: parsed.estimateValue,
          estimateUnit: parsed.estimateUnit,
          startDate: parsed.startDate ? toTimestamp(parsed.startDate) : undefined,
          endDate: parsed.endDate ? toTimestamp(parsed.endDate) : undefined,
          nowNextLater: parsed.nowNextLater,
        });
        break;
      }
      case "roadmap.propose_update": {
        const parsed = parseToolInput(tool, roadmapAgentProposeUpdateInputSchema, raw);
        const proposed: RoadmapAgentProposeUpdateOutput["proposed"] = [];
        for (const update of parsed.updates) {
          const item = await this.roadmaps.getRoadmapItem(userId, update.itemId);
          if (item.roadmapId !== roadmapId) {
            throw new NotFoundException("Item not found in this roadmap");
          }
          const changes: Record<string, { from: unknown; to: unknown }> = {};
          const fields = update.fields;
          const consider = (field: string, from: unknown, to: unknown) => {
            if (to !== undefined && from !== to) {
              changes[field] = { from: from ?? null, to };
            }
          };
          consider("title", item.title, fields.title);
          consider("planningStatus", item.planningStatus, fields.planningStatus);
          consider("priority", item.priority, fields.priority);
          consider("estimateValue", item.estimateValue, fields.estimateValue);
          consider("estimateUnit", item.estimateUnit, fields.estimateUnit);
          consider("ownerId", item.ownerId, fields.ownerId);
          consider("nowNextLater", item.nowNextLater, fields.nowNextLater);
          if (fields.startDate !== undefined) {
            const from = item.startDate ? item.startDate.slice(0, 10) : null;
            if (from !== fields.startDate) changes.startDate = { from, to: fields.startDate };
          }
          if (fields.endDate !== undefined) {
            const from = item.endDate ? item.endDate.slice(0, 10) : null;
            if (from !== fields.endDate) changes.endDate = { from, to: fields.endDate };
          }
          proposed.push({ itemId: update.itemId, changes });
        }
        result = roadmapAgentProposeUpdateOutputSchema.parse({
          roadmapId,
          proposed,
          applied: false,
        });
        break;
      }
      case "roadmap.analyze_dependencies": {
        parseToolInput(tool, roadmapAgentAnalyzeDependenciesInputSchema, raw);
        result = await this.dependencies.getAnalysis(userId, roadmapId);
        break;
      }
      case "roadmap.calculate_schedule": {
        const parsed = parseToolInput(tool, roadmapAgentCalculateScheduleInputSchema, raw);
        result = await this.scheduling.calculate(userId, roadmapId, {
          startDate: parsed.startDate ?? new Date().toISOString().slice(0, 10),
          hoursPerDay: parsed.hoursPerDay ?? 8,
          holidays: parsed.holidays ?? [],
          capacityPlanId: parsed.capacityPlanId,
        });
        break;
      }
      case "roadmap.simulate": {
        const parsed = parseToolInput(tool, roadmapAgentSimulateInputSchema, raw);
        result = await this.scenarios.simulate(userId, roadmapId, {
          assumptions: (parsed.assumptions ?? {}) as Parameters<
            RoadmapsScenariosService["simulate"]
          >[2]["assumptions"],
        });
        break;
      }
      case "roadmap.compare_scenarios": {
        const parsed = parseToolInput(tool, roadmapAgentCompareScenariosInputSchema, raw);
        const a = await this.scenarios.getScenario(userId, roadmapId, parsed.scenarioAId);
        const b = await this.scenarios.getScenario(userId, roadmapId, parsed.scenarioBId);
        const summarize = (s: typeof a) => ({
          id: s.id,
          name: s.name,
          finishDate: s.summary?.finishDate ?? null,
          itemCount: s.summary?.itemCount ?? null,
          delayedMilestoneCount: s.summary?.delayedMilestoneCount ?? null,
        });
        const sa = summarize(a);
        const sb = summarize(b);
        result = roadmapAgentCompareScenariosOutputSchema.parse({
          roadmapId,
          a: sa,
          b: sb,
          finishShiftWorkingDays:
            sa.finishDate && sb.finishDate
              ? workingDaysBetweenIso(sa.finishDate.slice(0, 10), sb.finishDate.slice(0, 10), [])
              : null,
        });
        break;
      }
      case "roadmap.analyze_risks": {
        const parsed = parseToolInput(tool, roadmapAgentAnalyzeRisksInputSchema, raw);
        result = await this.risks.detect(userId, roadmapId, {
          capacityPlanId: parsed.capacityPlanId,
        });
        break;
      }
      case "roadmap.request_review": {
        const parsed = parseToolInput(tool, roadmapAgentRequestReviewInputSchema, raw);
        const roadmap = await this.roadmaps.getRoadmap(userId, roadmapId);
        await writeAudit(userId, "roadmap.review.requested", roadmapId, roadmap.workspaceId, {
          note: parsed.note ?? null,
        });
        result = roadmapAgentRequestReviewOutputSchema.parse({
          roadmapId,
          status: "REQUESTED",
          requestedBy: userId,
          note: parsed.note ?? null,
        });
        break;
      }
      default:
        throw new BadRequestException(`Unknown roadmap agent tool: ${tool}`);
    }

    return { tool, result };
  }
}

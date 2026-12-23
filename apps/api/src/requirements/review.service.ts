import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  RecordReviewInput,
  RecordReviewResult,
  RequirementLifecycle,
  RequirementReviewAction,
  RequirementReviewDto,
} from "@onesource/shared";
import { RequirementsService } from "./requirements.service.js";

// Stage 3.8.15: review & approval. Actions map onto lifecycle transitions
// (enforced by RequirementsService.updateRequirement, including the
// criteria-or-exception approval gate). Each action appends an immutable
// RequirementReview row after the transition succeeds.

const ACTION_TARGET: Record<RequirementReviewAction, RequirementLifecycle> = {
  SUBMITTED: "SUBMITTED",
  APPROVED: "APPROVED",
  CHANGES_REQUESTED: "CHANGES_REQUESTED",
  REJECTED: "CHANGES_REQUESTED",
  SUPERSEDED: "SUPERSEDED",
};

const ACTION_FROM: Record<RequirementReviewAction, RequirementLifecycle[]> = {
  SUBMITTED: ["DRAFT"],
  APPROVED: ["IN_REVIEW"],
  CHANGES_REQUESTED: ["IN_REVIEW"],
  REJECTED: ["IN_REVIEW"],
  SUPERSEDED: ["APPROVED"],
};

function toReviewDto(row: {
  id: string;
  entityId: string;
  projectId: string;
  action: string;
  rationale: string | null;
  reviewerId: string | null;
  createdById: string;
  createdAt: Date;
}): RequirementReviewDto {
  return {
    id: row.id,
    requirementId: row.entityId,
    projectId: row.projectId,
    action: row.action as RequirementReviewAction,
    rationale: row.rationale,
    reviewerId: row.reviewerId,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class ReviewService {
  constructor(@Inject(RequirementsService) private readonly requirements: RequirementsService) {}

  async recordReview(
    userId: string,
    entityId: string,
    input: RecordReviewInput,
  ): Promise<RecordReviewResult> {
    const current = await this.requirements.getRequirement(userId, entityId);
    if (!ACTION_FROM[input.action].includes(current.lifecycle)) {
      throw new BadRequestException(
        `Cannot record ${input.action} from lifecycle ${current.lifecycle}. ` +
          `Expected one of: ${ACTION_FROM[input.action].join(", ")}.`,
      );
    }
    const updated = await this.requirements.updateRequirement(userId, entityId, {
      lifecycle: ACTION_TARGET[input.action],
      changeReason: input.rationale ?? `Review ${input.action} (3.8.15)`,
      expectedVersion: current.version,
    });
    const row = await prisma.requirementReview.create({
      data: {
        entityId,
        projectId: current.projectId,
        action: input.action,
        rationale: input.rationale ?? null,
        reviewerId: input.reviewerId ?? null,
        createdById: userId,
      },
    });
    return { review: toReviewDto(row), requirement: updated };
  }

  async listReviews(userId: string, entityId: string): Promise<RequirementReviewDto[]> {
    await this.requirements.getRequirement(userId, entityId);
    const rows = await prisma.requirementReview.findMany({
      where: { entityId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toReviewDto);
  }
}

import { Inject, Injectable } from "@nestjs/common";
import type { CompareAlternativesInput, CompareAlternativesOutput } from "@onesource/shared";
import { DecisionsService } from "./decisions.service.js";
import { compareAlternatives } from "./decisions-tradeoff-engine.js";

/**
 * Stage 3.11.7 trade-off comparison: read-gated, delegates to the
 * pure deterministic engine over the decision's recorded
 * alternatives. Writes nothing.
 */
@Injectable()
export class DecisionsTradeoffService {
  constructor(@Inject(DecisionsService) private readonly decisions: DecisionsService) {}

  async compare(
    userId: string,
    decisionId: string,
    input: CompareAlternativesInput,
  ): Promise<CompareAlternativesOutput> {
    const dto = await this.decisions.getDecision(userId, decisionId);
    return compareAlternatives(
      { id: dto.id, decisionKey: dto.decisionKey, alternatives: dto.alternatives },
      input,
    );
  }
}

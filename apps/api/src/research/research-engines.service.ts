import { Inject, Injectable } from "@nestjs/common";
import type {
  CompetitorAnalysisDto,
  CompetitorCompare,
  CriticAnalysisDto,
  CustomerAnalysisDto,
  MarketAnalysisDto,
  OpportunityAnalysisDto,
  OpportunityScoreFramework,
  TechnicalAnalysisDto,
  VerificationAnalysisDto,
} from "@onesource/shared";
import { CompetitorEngineService } from "./engines/competitor-engine.service.js";
import { CriticEngineService } from "./engines/critic-engine.service.js";
import { CustomerEngineService } from "./engines/customer-engine.service.js";
import { MarketEngineService } from "./engines/market-engine.service.js";
import { OpportunityEngineService } from "./engines/opportunity-engine.service.js";
import { TechnicalEngineService } from "./engines/technical-engine.service.js";
import { VerificationEngineService } from "./engines/verification-engine.service.js";

/**
 * 3.5.21: facade + barrel for the research intelligence engines.
 *
 * The former 2,182-line service is split into one module per engine under
 * `engines/` (each ≤ ~400 lines). Pure validators/detectors keep their
 * historical import path via the re-exports below, and the controller's
 * single `ResearchEnginesService` dependency delegates unchanged.
 */
export { validateMarketFigure, validateMarketReport } from "./engines/market-engine.service.js";
export {
  validateCompetitorProfile,
  validateCompetitorReport,
} from "./engines/competitor-engine.service.js";
export { diffCompetitorReports } from "./engines/competitor-diff.js";
export { validateCustomerReport } from "./engines/customer-engine.service.js";
export {
  computeOpportunityScore,
  validateOpportunityReport,
} from "./engines/opportunity-engine.service.js";
export { validateTechnicalReport } from "./engines/technical-engine.service.js";
export {
  verifySessionEvidence,
  type VerifiableClaim,
  type VerifiableFinding,
  type VerifiableSource,
} from "./engines/verification-checker.js";
export {
  detectCriticChallenges,
  validateCriticChallenges,
  type CriticDetectorInput,
} from "./engines/critic-detector.js";

@Injectable()
export class ResearchEnginesService {
  constructor(
    @Inject(MarketEngineService) private readonly market: MarketEngineService,
    @Inject(CompetitorEngineService) private readonly competitor: CompetitorEngineService,
    @Inject(CustomerEngineService) private readonly customer: CustomerEngineService,
    @Inject(OpportunityEngineService) private readonly opportunity: OpportunityEngineService,
    @Inject(TechnicalEngineService) private readonly technical: TechnicalEngineService,
    @Inject(VerificationEngineService) private readonly verification: VerificationEngineService,
    @Inject(CriticEngineService) private readonly critic: CriticEngineService,
  ) {}

  generateMarketAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<MarketAnalysisDto> {
    return this.market.generateMarketAnalysis(userId, sessionId, runId);
  }
  listMarketAnalyses(userId: string, sessionId: string): Promise<MarketAnalysisDto[]> {
    return this.market.listMarketAnalyses(userId, sessionId);
  }
  getMarketAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<MarketAnalysisDto> {
    return this.market.getMarketAnalysis(userId, sessionId, analysisId);
  }

  generateCompetitorAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<CompetitorAnalysisDto> {
    return this.competitor.generateCompetitorAnalysis(userId, sessionId, runId);
  }
  listCompetitorAnalyses(userId: string, sessionId: string): Promise<CompetitorAnalysisDto[]> {
    return this.competitor.listCompetitorAnalyses(userId, sessionId);
  }
  getCompetitorAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<CompetitorAnalysisDto> {
    return this.competitor.getCompetitorAnalysis(userId, sessionId, analysisId);
  }
  compareCompetitorAnalyses(
    userId: string,
    sessionId: string,
    fromId: string,
    toId: string,
  ): Promise<CompetitorCompare> {
    return this.competitor.compareCompetitorAnalyses(userId, sessionId, fromId, toId);
  }

  generateCustomerAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<CustomerAnalysisDto> {
    return this.customer.generateCustomerAnalysis(userId, sessionId, runId);
  }
  listCustomerAnalyses(userId: string, sessionId: string): Promise<CustomerAnalysisDto[]> {
    return this.customer.listCustomerAnalyses(userId, sessionId);
  }
  getCustomerAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<CustomerAnalysisDto> {
    return this.customer.getCustomerAnalysis(userId, sessionId, analysisId);
  }

  generateOpportunityAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
    framework: OpportunityScoreFramework | undefined,
    humanScores: { title: string; inputs: { key: string; value: number }[] }[] | undefined,
  ): Promise<OpportunityAnalysisDto> {
    return this.opportunity.generateOpportunityAnalysis(
      userId,
      sessionId,
      runId,
      framework,
      humanScores,
    );
  }
  listOpportunityAnalyses(userId: string, sessionId: string): Promise<OpportunityAnalysisDto[]> {
    return this.opportunity.listOpportunityAnalyses(userId, sessionId);
  }
  getOpportunityAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<OpportunityAnalysisDto> {
    return this.opportunity.getOpportunityAnalysis(userId, sessionId, analysisId);
  }

  generateTechnicalAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<TechnicalAnalysisDto> {
    return this.technical.generateTechnicalAnalysis(userId, sessionId, runId);
  }
  listTechnicalAnalyses(userId: string, sessionId: string): Promise<TechnicalAnalysisDto[]> {
    return this.technical.listTechnicalAnalyses(userId, sessionId);
  }
  getTechnicalAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<TechnicalAnalysisDto> {
    return this.technical.getTechnicalAnalysis(userId, sessionId, analysisId);
  }

  runVerification(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<VerificationAnalysisDto> {
    return this.verification.runVerification(userId, sessionId, runId);
  }
  listVerifications(userId: string, sessionId: string): Promise<VerificationAnalysisDto[]> {
    return this.verification.listVerifications(userId, sessionId);
  }
  getVerification(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<VerificationAnalysisDto> {
    return this.verification.getVerification(userId, sessionId, analysisId);
  }

  generateCriticAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<CriticAnalysisDto> {
    return this.critic.generateCriticAnalysis(userId, sessionId, runId);
  }
  listCriticAnalyses(userId: string, sessionId: string): Promise<CriticAnalysisDto[]> {
    return this.critic.listCriticAnalyses(userId, sessionId);
  }
  getCriticAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<CriticAnalysisDto> {
    return this.critic.getCriticAnalysis(userId, sessionId, analysisId);
  }
}

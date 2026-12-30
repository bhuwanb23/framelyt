import type {
  ResearchCapability,
  ResearchClaimStatus,
  ResearchFinding,
  ResearchFindingStatus,
  ResearchSessionDetail,
  ResearchSessionStatus,
  ResearchSource,
  ResearchSourceKind,
  ResearchTrust,
} from "@onesource/shared";

/**
 * 3.5.20: research workspace constants, extracted from the mega-component.
 * Behaviour unchanged — pure move.
 */

export const CAPABILITIES: ResearchCapability[] = [
  "MARKET",
  "COMPETITOR",
  "CUSTOMER",
  "PRODUCT_DISCOVERY",
  "TECHNICAL",
  "BUSINESS",
  "INDUSTRY",
  "VALIDATION",
];
export const CAPABILITY_LABELS: Record<ResearchCapability, string> = {
  MARKET: "Market",
  COMPETITOR: "Competitor",
  CUSTOMER: "Customer",
  PRODUCT_DISCOVERY: "Product discovery",
  TECHNICAL: "Technical",
  BUSINESS: "Business",
  INDUSTRY: "Industry",
  VALIDATION: "Validation",
};
export const SOURCE_KINDS: ResearchSourceKind[] = [
  "UPLOAD",
  "EXTERNAL_URL",
  "KNOWLEDGE",
  "PRODUCT_BRAIN",
];
export const TRUST_LEVELS: ResearchTrust[] = ["UNVERIFIED", "SECONDARY", "PRIMARY"];
export const FINDING_STATUSES: ResearchFindingStatus[] = [
  "UNVERIFIED",
  "SUPPORTED",
  "CONTRADICTED",
  "ASSUMPTION",
];
export const CLAIM_STATUSES: ResearchClaimStatus[] = [
  "SUPPORTED",
  "PARTIALLY_SUPPORTED",
  "UNVERIFIED",
  "CONTRADICTED",
  "OUTDATED",
];

export const STATUS_STYLE: Record<ResearchSessionStatus, string> = {
  DRAFT: "bg-surface-container-high text-on-surface-variant",
  PLANNED: "bg-warning-container text-on-warning-container",
  APPROVED: "bg-secondary-container text-on-secondary-container",
  RUNNING: "bg-primary-container text-on-primary-container",
  PAUSED: "bg-surface-container-high text-on-surface",
  COMPLETED: "bg-success-container text-on-success-container",
  FAILED: "bg-error-container text-on-error-container",
  CANCELLED: "bg-surface-container-high text-on-surface-variant",
};

export const TERMINAL: ResearchSessionStatus[] = ["COMPLETED", "FAILED", "CANCELLED"];

export type SessionBundle = {
  detail: ResearchSessionDetail;
  sources: ResearchSource[];
  findings: ResearchFinding[];
};

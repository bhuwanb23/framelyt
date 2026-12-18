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
  DRAFT: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100",
  PLANNED: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  APPROVED: "bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-100",
  RUNNING: "bg-violet-100 text-violet-900 dark:bg-violet-900/40 dark:text-violet-100",
  PAUSED: "bg-yellow-100 text-yellow-900 dark:bg-yellow-900/40 dark:text-yellow-100",
  COMPLETED: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  FAILED: "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100",
  CANCELLED: "bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400",
};

export const TERMINAL: ResearchSessionStatus[] = ["COMPLETED", "FAILED", "CANCELLED"];

export type SessionBundle = {
  detail: ResearchSessionDetail;
  sources: ResearchSource[];
  findings: ResearchFinding[];
};

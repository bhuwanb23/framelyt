/**
 * Stage 3.11 domain event names (frozen in 3.11.1, Wave A).
 * Services write audit events under these action names; the event
 * bus/stream consumers arrive with later stages. Keeping the names
 * as consts here prevents string drift across services.
 */

export const DECISION_EVENTS = [
  "decision.created",
  "decision.submitted",
  "decision.approved",
  "decision.rejected",
  "decision.superseded",
  "decision.review.requested",
  "decision.updated",
  "decision.deleted",
] as const;
export type DecisionEvent = (typeof DECISION_EVENTS)[number];

export const CHANGE_EVENTS = [
  "change.requested",
  "change.analyzed",
  "change.approved",
  "change.rejected",
  "change.applied",
  "change.failed",
  "change.updated",
  "change.cancelled",
] as const;
export type ChangeEvent = (typeof CHANGE_EVENTS)[number];

/** Audit entity tags used by the decisions module (pattern: roadmap/task services). */
export const DECISION_AUDIT_ENTITY = "decision";
export const CHANGE_REQUEST_AUDIT_ENTITY = "change_request";

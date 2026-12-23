import { describe, expect, it } from "vitest";
import {
  DECISION_LIFECYCLE_TRANSITIONS,
  createDecisionRecordInputSchema,
  createChangeRequestInputSchema,
  toDecisionLifecycleStatus,
} from "./decisions.js";

describe("3.11 decision contracts", () => {
  it("normalizes legacy payload statuses onto the lifecycle", () => {
    expect(toDecisionLifecycleStatus("ACCEPTED")).toBe("APPROVED");
    expect(toDecisionLifecycleStatus("PROPOSED")).toBe("PROPOSED");
    expect(toDecisionLifecycleStatus("SUPERSEDED")).toBe("SUPERSEDED");
    expect(toDecisionLifecycleStatus(undefined)).toBe("DRAFT");
    expect(toDecisionLifecycleStatus("bogus")).toBe("DRAFT");
  });

  it("freezes transition maps with terminal states", () => {
    expect(DECISION_LIFECYCLE_TRANSITIONS.DRAFT).toContain("PROPOSED");
    expect(DECISION_LIFECYCLE_TRANSITIONS.IN_REVIEW).toContain("APPROVED");
    expect(DECISION_LIFECYCLE_TRANSITIONS.APPROVED).not.toContain("IN_REVIEW");
    expect(DECISION_LIFECYCLE_TRANSITIONS.ARCHIVED).toHaveLength(0);
  });

  it("validates create inputs strictly", () => {
    expect(
      createDecisionRecordInputSchema.safeParse({ title: "Use invites", choice: "Invite-only" })
        .success,
    ).toBe(true);
    expect(createDecisionRecordInputSchema.safeParse({ title: "x", unknownField: 1 }).success).toBe(
      false,
    );
    expect(
      createChangeRequestInputSchema.safeParse({ title: "Remove WhatsApp", reason: "Scope cut" })
        .success,
    ).toBe(true);
    expect(createChangeRequestInputSchema.safeParse({ title: "No reason" }).success).toBe(false);
  });
});

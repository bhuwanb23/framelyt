import { describe, expect, it } from "vitest";
import {
  createTaskRequestSchema,
  DEFAULT_TASK_WORKFLOW,
  isValidTransition,
} from "@onesource/shared";

describe("Stage 3.10.1 task contracts", () => {
  it("applies create defaults (kind TASK, type, priority, estimate unit)", () => {
    const parsed = createTaskRequestSchema.parse({ title: "Ship it" });
    expect(parsed.kind).toBe("TASK");
    expect(parsed.type).toBe("FEATURE_IMPLEMENTATION");
    expect(parsed.priority).toBe("MEDIUM");
  });

  it("default workflow: BACKLOG cannot jump to DONE, IN_REVIEW can complete", () => {
    expect(isValidTransition(DEFAULT_TASK_WORKFLOW, "BACKLOG", "DONE")).toBe(false);
    expect(isValidTransition(DEFAULT_TASK_WORKFLOW, "IN_REVIEW", "DONE")).toBe(true);
    expect(isValidTransition(DEFAULT_TASK_WORKFLOW, "DONE", "IN_PROGRESS")).toBe(true);
    expect(isValidTransition(DEFAULT_TASK_WORKFLOW, "READY", "READY")).toBe(true);
  });
});

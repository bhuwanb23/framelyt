import { describe, expect, it } from "vitest";
import { analyzeChanges, valuesEqual } from "./structured-concurrency.js";

// Stage 3.15.10 unit coverage for the field-level conflict analyzer
// (pure logic; API-level behavior is covered in main.subphase-3.15.test.ts).

const CONSEQUENTIAL = new Set(["status", "payload"]);

describe("structured concurrency (3.15.10)", () => {
  it("merges disjoint fields when base matches current", () => {
    const r = analyzeChanges({
      submitted: { description: "A desc" },
      current: { title: "B title", description: "orig desc" },
      base: { description: "orig desc", title: "orig title" },
      consequentialFields: CONSEQUENTIAL,
    });
    expect(r.conflicts).toEqual([]);
    expect(r.applicableFields).toEqual(["description"]);
  });

  it("conflicts on same-field edits with base/your/current values", () => {
    const r = analyzeChanges({
      submitted: { title: "A title" },
      current: { title: "B title" },
      base: { title: "orig title" },
      consequentialFields: CONSEQUENTIAL,
    });
    expect(r.applicableFields).toEqual([]);
    expect(r.conflicts).toHaveLength(1);
    expect(r.conflicts[0]).toMatchObject({
      field: "title",
      baseValue: "orig title",
      yourValue: "A title",
      currentValue: "B title",
    });
  });

  it("never merges consequential fields even when base matches current", () => {
    const r = analyzeChanges({
      submitted: { status: "IN_PROGRESS" },
      current: { status: "BACKLOG" },
      base: { status: "BACKLOG" },
      consequentialFields: CONSEQUENTIAL,
    });
    expect(r.applicableFields).toEqual([]);
    expect(r.conflicts.map((c) => c.field)).toEqual(["status"]);
  });

  it("without base, differing fields conflict (strict OCC)", () => {
    const r = analyzeChanges({
      submitted: { title: "A title" },
      current: { title: "B title" },
      consequentialFields: CONSEQUENTIAL,
    });
    expect(r.conflicts).toHaveLength(1);
    expect(r.conflicts[0]?.baseValue).toBeNull();
  });

  it("treats already-applied values as merged, not conflicts", () => {
    const r = analyzeChanges({
      submitted: { title: "B title", description: "A desc" },
      current: { title: "B title", description: "orig desc" },
      base: { description: "orig desc" },
      consequentialFields: CONSEQUENTIAL,
    });
    expect(r.conflicts).toEqual([]);
    expect(r.mergedFields).toEqual(["title"]);
    expect(r.applicableFields).toEqual(["description"]);
  });

  it("valuesEqual handles nested payloads and dates", () => {
    expect(valuesEqual({ a: 1, b: [2, 3] }, { a: 1, b: [2, 3] })).toBe(true);
    expect(valuesEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(valuesEqual(new Date(1000), new Date(1000))).toBe(true);
    expect(valuesEqual(null, undefined)).toBe(false);
  });
});

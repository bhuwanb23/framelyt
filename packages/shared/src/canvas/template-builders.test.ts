import { describe, expect, it } from "vitest";
import { canvasDocumentSchema } from "./connection.js";
import { validateCanvasDocument } from "./validate.js";
import {
  CANVAS_TEMPLATES,
  canvasTemplateSummaries,
  getCanvasTemplate,
} from "./template-builders.js";

describe("CANVAS_TEMPLATES registry", () => {
  it("contains twelve unique templates", () => {
    expect(CANVAS_TEMPLATES).toHaveLength(12);
    expect(new Set(CANVAS_TEMPLATES.map((t) => t.id)).size).toBe(12);
  });

  it("summaries match the registry metadata", () => {
    const summaries = canvasTemplateSummaries();
    expect(summaries).toHaveLength(12);
    for (const summary of summaries) {
      expect(summary.title.length).toBeGreaterThan(0);
      expect(summary.description.length).toBeGreaterThan(0);
    }
  });

  it("resolves by id and misses cleanly", () => {
    expect(getCanvasTemplate("user-journey")?.title).toBe("User journey");
    expect(getCanvasTemplate("mind-map")?.canvasType).toBe("MIND_MAP");
    expect(getCanvasTemplate("no-such-template")).toBeUndefined();
  });
});

describe("template builders", () => {
  for (const template of CANVAS_TEMPLATES) {
    it(`${template.id} builds a schema-valid, graph-valid document`, () => {
      const doc = template.build();
      const parsed = canvasDocumentSchema.safeParse(doc);
      expect(parsed.success).toBe(true);
      expect(validateCanvasDocument(doc)).toEqual([]);
      expect(doc.elements.length).toBeGreaterThanOrEqual(3);
      // Every template implies connections except the matrix plot.
      if (template.id !== "impact-effort-matrix") {
        expect(doc.connections.length).toBeGreaterThanOrEqual(1);
      }
    });
  }

  it("builders are deterministic and idempotent", () => {
    for (const template of CANVAS_TEMPLATES) {
      expect(template.build()).toEqual(template.build());
    }
  });

  it("mind map centers the vision node with branches around it", () => {
    const doc = getCanvasTemplate("mind-map")!.build();
    const center = doc.elements.find((el) => el.id === "mm-center")!;
    expect(center.position).toEqual({ x: 480, y: 340 });
    const branch = doc.elements.find((el) => el.id === "mm-users")!;
    expect(branch.position).not.toEqual(center.position);
  });
});

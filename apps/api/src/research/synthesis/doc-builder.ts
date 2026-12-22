import type { ResearchReportDto } from "@onesource/shared";

/**
 * 3.5.16: render a synthesis report as ProseMirror JSON for Document Studio.
 *
 * Headings/paragraphs are plain PM nodes. A `reference` chip node is emitted
 * only for findings already saved to the Product Brain (their brainEntityId
 * resolves through the 3.4.9/3.4.10 citation machinery); findings without a
 * Brain entity are cited by the section's source list instead of a broken chip.
 */

type PmNode = Record<string, unknown>;

function heading(level: 1 | 2, text: string): PmNode {
  return { type: `heading`, attrs: { level }, content: [{ type: "text", text }] };
}

function paragraph(text: string): PmNode {
  return { type: "paragraph", content: [{ type: "text", text }] };
}

function citationChip(entityId: string, label: string, excerpt: string, blockId: string): PmNode {
  return {
    type: "reference",
    attrs: {
      // Document validation requires every block node to carry a stable,
      // unique attrs.id (previously only findings saved to the Product
      // Brain hit this path, so report generation failed after a brain
      // save; the same finding can appear in several sections).
      id: blockId,
      entityId,
      entityType: "SOURCE",
      label,
      entityVersion: null,
      sourceVersion: null,
      sourceLocation: null,
      excerpt,
      verificationStatus: "verified",
    },
  };
}

export function buildReportDocument(
  report: Omit<ResearchReportDto, "artifactId">,
  brainEntityByFindingId: ReadonlyMap<string, string>,
): string {
  const content: PmNode[] = [heading(1, report.title)];
  for (const s of report.sections) {
    content.push(heading(2, s.title));
    for (const p of s.paragraphs) content.push(paragraph(p));
    for (const findingId of s.findingIds) {
      const entityId = brainEntityByFindingId.get(findingId);
      if (entityId) {
        content.push(
          citationChip(
            entityId,
            "Brain finding",
            `Research finding ${findingId}`,
            `ref-${entityId}-${s.key}`,
          ),
        );
      }
    }
    if (s.sourceIds.length > 0) {
      const titles = s.sourceIds
        .map((id) => report.sources.find((src) => src.id === id)?.title ?? id)
        .join("; ");
      content.push(paragraph(`Sources: ${titles}`));
    }
  }

  content.push(heading(2, "Limitations"));
  if (report.limitations.length === 0) {
    content.push(paragraph("No limitations were recorded during synthesis."));
  } else {
    for (const line of report.limitations) content.push(paragraph(`- ${line}`));
  }

  content.push(heading(2, "Sources"));
  if (report.sources.length === 0) {
    content.push(paragraph("No sources were captured for this investigation."));
  } else {
    for (const src of report.sources) {
      content.push(paragraph(`- ${src.title}${src.url ? ` (${src.url})` : ""} [${src.trust}]`));
    }
  }
  content.push(paragraph(`Methodology: ${report.methodology} Scope: ${report.scope}`));
  // Document Studio requires stable attrs.id on block nodes (heading/
  // paragraph/...); assign sequential ids so comments/edits can address them.
  const BLOCK_TYPES = new Set([
    "paragraph",
    "heading",
    "bulletList",
    "orderedList",
    "taskList",
    "blockquote",
    "codeBlock",
  ]);
  const stamped = content.map((node, i) =>
    BLOCK_TYPES.has(String(node["type"]))
      ? {
          ...node,
          attrs: {
            ...((node["attrs"] as Record<string, unknown> | undefined) ?? {}),
            id: `block-${i + 1}`,
          },
        }
      : node,
  );
  return JSON.stringify({ type: "doc", content: stamped });
}

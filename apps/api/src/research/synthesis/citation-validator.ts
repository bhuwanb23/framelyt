import type { ResearchReportSection } from "@onesource/shared";

/**
 * 3.5.16 citation validation (pure, unit-tested).
 *
 * A synthesized report may only cite findings and sources that exist in the
 * session. Ids that do not resolve are stripped, and any section that makes
 * claims (has paragraphs) but ends up with no valid citation produces a
 * limitation entry — the problem is surfaced in the report, never hidden.
 */

export interface CitationSets {
  findingIds: ReadonlySet<string>;
  sourceIds: ReadonlySet<string>;
}

export interface ValidatedReport {
  sections: ResearchReportSection[];
  limitations: string[];
  /** Ids removed because they did not resolve in the session. */
  strippedFindingIds: string[];
  strippedSourceIds: string[];
}

export function validateReportCitations(
  sections: ResearchReportSection[],
  sets: CitationSets,
  extraLimitations: string[] = [],
): ValidatedReport {
  const limitations: string[] = [...extraLimitations];
  const strippedFindingIds: string[] = [];
  const strippedSourceIds: string[] = [];

  const cleaned = sections.map((section) => {
    const findingIds = section.findingIds.filter((id) => {
      const ok = sets.findingIds.has(id);
      if (!ok) strippedFindingIds.push(id);
      return ok;
    });
    const sourceIds = section.sourceIds.filter((id) => {
      const ok = sets.sourceIds.has(id);
      if (!ok) strippedSourceIds.push(id);
      return ok;
    });
    if (section.paragraphs.length > 0 && findingIds.length === 0 && sourceIds.length === 0) {
      limitations.push(
        `Section "${section.title}" makes claims without a valid evidence link in this session; treat it as uncorroborated.`,
      );
    }
    return { ...section, findingIds, sourceIds };
  });

  return { sections: cleaned, limitations, strippedFindingIds, strippedSourceIds };
}

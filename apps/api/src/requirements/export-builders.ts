import type { GeneratedSection, HandoffKind } from "@onesource/shared";

/**
 * Stage 3.8.19 deterministic export builders (pure). Every format preserves
 * stable REQ keys + versions + traceability (dependencies, evidence
 * locations, parent) exactly as loaded — nothing is invented at export time.
 */
export interface ExportRow {
  id: string;
  key: string;
  title: string;
  lifecycle: string;
  scope: string;
  priority: string | null;
  reqType: string;
  version: number;
  statement: string;
  rationale: string | null;
  targetUser: string | null;
  businessObjective: string | null;
  origin: string;
  parentKey: string | null;
  criteria: Array<{ format: string; text: string; status?: string }>;
  criteriaException: boolean;
  openQuestions: string[];
  dependencyKeys: string[];
  dependentKeys: string[];
  evidenceLocations: string[];
}

export interface ExportMeta {
  generatedAt: string;
  baselineName: string | null;
  baselineVersionLabel: string | null;
}

export interface ChangeReportData {
  added: Array<{ key: string; title: string }>;
  removed: Array<{ key: string; title: string; baselineVersion: number }>;
  changed: Array<{ key: string; title: string; baselineVersion: number; currentVersion: number }>;
  unchangedCount: number;
}

function metaLine(row: ExportRow): string {
  const parts = [
    `Lifecycle: ${row.lifecycle}`,
    `Scope: ${row.scope}`,
    `Priority: ${row.priority ?? "(none)"}`,
    `Type: ${row.reqType}`,
    `Version: v${row.version}`,
    `Origin: ${row.origin}`,
  ];
  if (row.parentKey) parts.push(`Parent: ${row.parentKey}`);
  return parts.join(" · ");
}

function criteriaLines(row: ExportRow): string[] {
  if (row.criteria.length === 0) {
    return [
      row.criteriaException ? "Criteria: exception recorded (none)" : "Criteria: none recorded",
    ];
  }
  return row.criteria.map((c) => `- [ ] (${c.format}) ${c.text}`);
}

function depsLine(row: ExportRow): string {
  return `Depends on: ${row.dependencyKeys.length > 0 ? row.dependencyKeys.join(", ") : "none"}`;
}

function evidenceLine(row: ExportRow): string {
  return `Evidence: ${row.evidenceLocations.length > 0 ? row.evidenceLocations.join("; ") : "none recorded"}`;
}

export function buildRequirementsMarkdown(rows: ExportRow[], meta: ExportMeta): string {
  const lines: string[] = [
    "# Requirements Specification",
    "",
    `Generated: ${meta.generatedAt}`,
    meta.baselineName
      ? `Baseline: ${meta.baselineName} (${meta.baselineVersionLabel ?? ""}) — frozen snapshot`
      : "Scope: current requirements",
    `Requirements: ${rows.length}`,
    "",
  ];
  for (const row of rows) {
    lines.push(`## ${row.key} — ${row.title}`);
    lines.push("");
    lines.push(metaLine(row));
    lines.push("");
    lines.push(row.statement || "(no statement)");
    if (row.rationale) lines.push("", `Rationale: ${row.rationale}`);
    if (row.businessObjective) lines.push(`Business objective: ${row.businessObjective}`);
    if (row.targetUser) lines.push(`Target user: ${row.targetUser}`);
    lines.push("", "Acceptance criteria:");
    lines.push(...criteriaLines(row).map((l) => (l.startsWith("-") ? l : `- ${l}`)));
    lines.push(depsLine(row));
    lines.push(evidenceLine(row));
    if (row.openQuestions.length > 0) {
      lines.push(`Open questions: ${row.openQuestions.join("; ")}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildRequirementsCsv(rows: ExportRow[]): string {
  const header = [
    "key",
    "title",
    "lifecycle",
    "scope",
    "priority",
    "version",
    "reqType",
    "parentKey",
    "statement",
    "dependencyKeys",
    "dependentKeys",
    "evidenceCount",
    "criteriaCount",
  ];
  const lines = [header.join(",")];
  for (const row of rows) {
    lines.push(
      [
        csvCell(row.key),
        csvCell(row.title),
        csvCell(row.lifecycle),
        csvCell(row.scope),
        csvCell(row.priority ?? ""),
        row.version,
        csvCell(row.reqType),
        csvCell(row.parentKey ?? ""),
        csvCell(row.statement),
        csvCell(row.dependencyKeys.join(";")),
        csvCell(row.dependentKeys.join(";")),
        row.evidenceLocations.length,
        row.criteria.length,
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function buildRequirementsJson(rows: ExportRow[], meta: ExportMeta): string {
  return JSON.stringify(
    {
      generatedAt: meta.generatedAt,
      baseline: meta.baselineName
        ? { name: meta.baselineName, versionLabel: meta.baselineVersionLabel }
        : null,
      count: rows.length,
      items: rows,
    },
    null,
    2,
  );
}

export interface HandoffExtras {
  baselineName?: string | null;
  baselineVersionLabel?: string | null;
  changeReport?: ChangeReportData | null;
}

function specSections(rows: ExportRow[], meta: ExportMeta): GeneratedSection[] {
  const sections: GeneratedSection[] = [
    {
      heading: "Requirements specification",
      level: 1,
      paragraphs: [
        `Generated ${meta.generatedAt} from ${rows.length} requirement(s).`,
        meta.baselineName
          ? `Baseline: ${meta.baselineName} (${meta.baselineVersionLabel ?? ""}) — frozen snapshot; dependency and evidence data reflect export time.`
          : "Current (unbaselined) requirement set.",
      ],
    },
  ];
  for (const row of rows) {
    const paragraphs = [metaLine(row), "", row.statement || "(no statement)"];
    if (row.rationale) paragraphs.push(`Rationale: ${row.rationale}`);
    if (row.businessObjective) paragraphs.push(`Business objective: ${row.businessObjective}`);
    if (row.targetUser) paragraphs.push(`Target user: ${row.targetUser}`);
    paragraphs.push("Acceptance criteria:", ...criteriaLines(row));
    paragraphs.push(depsLine(row), evidenceLine(row));
    if (row.openQuestions.length > 0) {
      paragraphs.push(`Open questions: ${row.openQuestions.join("; ")}`);
    }
    sections.push({ heading: `${row.key} — ${row.title}`, level: 2, paragraphs });
  }
  return sections;
}

/** Deterministic section assembly for every 3.8.19 handoff kind. */
export function handoffSections(
  kind: HandoffKind,
  rows: ExportRow[],
  meta: ExportMeta,
  extras: HandoffExtras = {},
): GeneratedSection[] {
  switch (kind) {
    case "REQUIREMENTS_SPECIFICATION":
      return specSections(rows, meta);
    case "FEATURE_SPECIFICATION": {
      const groups = new Map<string, ExportRow[]>();
      for (const row of rows) {
        const g = row.parentKey ?? "Unparented";
        groups.set(g, [...(groups.get(g) ?? []), row]);
      }
      return [
        {
          heading: "Feature specification",
          level: 1,
          paragraphs: [`Grouped by parent requirement. Generated ${meta.generatedAt}.`],
        },
        ...[...groups.entries()].map(([group, members]) => ({
          heading: `Feature: ${group}`,
          level: 2,
          paragraphs: members.map(
            (r) =>
              `- ${r.key} ${r.title} (${r.lifecycle}, ${r.scope}, ${r.priority ?? "no priority"})`,
          ),
        })),
      ];
    }
    case "USER_STORY_COLLECTION":
      return [
        {
          heading: "User story collection",
          level: 1,
          paragraphs: [
            "Statements exactly as recorded; target users shown only where the requirement names one.",
          ],
        },
        {
          heading: "Stories",
          level: 2,
          paragraphs: rows.map(
            (r) =>
              `- ${r.key}: ${r.statement || r.title}${r.targetUser ? ` (target user: ${r.targetUser})` : ""} [${r.lifecycle}/${r.scope}]`,
          ),
        },
      ];
    case "ACCEPTANCE_CRITERIA_CHECKLIST":
      return [
        {
          heading: "Acceptance criteria checklist",
          level: 1,
          paragraphs: [`Generated ${meta.generatedAt}. Unchecked items are not yet verified.`],
        },
        ...rows.map((r) => ({
          heading: `${r.key} — ${r.title}`,
          level: 2,
          paragraphs: criteriaLines(r),
        })),
      ];
    case "TRACEABILITY_MATRIX":
      return [
        {
          heading: "Traceability matrix",
          level: 1,
          paragraphs: [
            "Links are shown only where recorded — a missing link is a gap to close, never backfilled here.",
          ],
        },
        ...rows.map((r) => ({
          heading: `${r.key} — ${r.title}`,
          level: 2,
          paragraphs: [
            evidenceLine(r),
            depsLine(r),
            `Parent: ${r.parentKey ?? "none"}`,
            `Criteria: ${r.criteria.length} recorded`,
            `Lifecycle: ${r.lifecycle} · version v${r.version}`,
          ],
        })),
      ];
    case "ENGINEERING_HANDOFF": {
      const open = rows.filter((r) => r.openQuestions.length > 0);
      const blocked = rows.filter((r) => r.dependencyKeys.length > 0);
      return [
        {
          heading: "Engineering handoff",
          level: 1,
          paragraphs: [
            `Generated ${meta.generatedAt}. ${rows.length} requirement(s): ` +
              `${rows.filter((r) => r.lifecycle === "APPROVED").length} approved, ` +
              `${rows.filter((r) => r.scope === "IN_SCOPE").length} in scope.`,
          ],
        },
        {
          heading: "Open questions",
          level: 2,
          paragraphs:
            open.length > 0
              ? open.map((r) => `- ${r.key}: ${r.openQuestions.join("; ")}`)
              : ["None recorded."],
        },
        {
          heading: "Dependency notes",
          level: 2,
          paragraphs:
            blocked.length > 0
              ? blocked.map((r) => `- ${r.key} depends on: ${r.dependencyKeys.join(", ")}`)
              : ["No dependencies recorded."],
        },
        ...specSections(rows, meta).slice(1),
      ];
    }
    case "CHANGE_REPORT": {
      const report = extras.changeReport ?? {
        added: [],
        removed: [],
        changed: [],
        unchangedCount: 0,
      };
      return [
        {
          heading: "Requirements change report",
          level: 1,
          paragraphs: [
            `Baseline: ${extras.baselineName ?? "(unnamed)"} (${extras.baselineVersionLabel ?? ""}) vs current.`,
            `Added: ${report.added.length} · Removed: ${report.removed.length} · Changed: ${report.changed.length} · Unchanged: ${report.unchangedCount}`,
          ],
        },
        {
          heading: "Changed since baseline",
          level: 2,
          paragraphs:
            report.changed.length > 0
              ? report.changed.map(
                  (c) =>
                    `- ${c.key} ${c.title} (baseline v${c.baselineVersion} → current v${c.currentVersion})`,
                )
              : ["No changed requirements."],
        },
        {
          heading: "Added since baseline",
          level: 2,
          paragraphs:
            report.added.length > 0 ? report.added.map((a) => `- ${a.key} ${a.title}`) : ["None."],
        },
        {
          heading: "Removed since baseline",
          level: 2,
          paragraphs:
            report.removed.length > 0
              ? report.removed.map((r) => `- ${r.key} ${r.title} (was v${r.baselineVersion})`)
              : ["None."],
        },
      ];
    }
    case "APPROVED_BASELINE_REPORT":
      return [
        {
          heading: "Approved baseline report",
          level: 1,
          paragraphs: [
            `Baseline: ${extras.baselineName ?? "(unnamed)"} (${extras.baselineVersionLabel ?? ""}).`,
            `${rows.length} frozen requirement(s). Later edits never mutate this report's source snapshot.`,
          ],
        },
        ...rows.map((r) => ({
          heading: `${r.key} — ${r.title}`,
          level: 2,
          paragraphs: [
            metaLine(r),
            r.statement || "(no statement)",
            `Evidence at export: ${r.evidenceLocations.length > 0 ? r.evidenceLocations.join("; ") : "none recorded"}`,
          ],
        })),
      ];
  }
}

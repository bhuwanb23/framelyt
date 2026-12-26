// Split from tasks.ts by the Validation & Refactor Sweep (S4, doc 180).
// Behavior-preserving; cross-section imports are explicit below.
import { z } from "zod";

import {
  ESTIMATE_UNIT_VALUES,
  TASK_KIND_VALUES,
  TASK_PRIORITY_VALUES,
  TASK_STATUS_VALUES,
  TASK_TYPE_VALUES,
} from "./tasks-core.js";
// --- Stage 3.10.22 import/export + integration contracts (contracts only) ---

export const TASK_EXPORT_FORMAT_VALUES = ["csv", "json", "md"] as const;
export type TaskExportFormat = (typeof TASK_EXPORT_FORMAT_VALUES)[number];

export interface TaskExportRowInput {
  key: string;
  title: string;
  kind: string;
  type: string;
  status: string;
  priority: string;
  assigneeId: string | null;
  dueDate: string | null;
  estimateValue: number | null;
  estimateUnit: string;
  estimateUncertain: boolean;
}

export const TASK_EXPORT_COLUMNS = [
  "key",
  "title",
  "kind",
  "type",
  "status",
  "priority",
  "assigneeId",
  "dueDate",
  "estimateValue",
  "estimateUnit",
  "estimateUncertain",
] as const;
export type TaskExportColumn = (typeof TASK_EXPORT_COLUMNS)[number];

function csvEscapeCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === "") {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function exportTasks(rows: TaskExportRowInput[], format: TaskExportFormat): string {
  if (format === "json") {
    return JSON.stringify(
      rows.map((r) => {
        const out: Record<string, unknown> = {};
        for (const col of TASK_EXPORT_COLUMNS) out[col] = r[col] ?? null;
        return out;
      }),
      null,
      2,
    );
  }
  if (format === "md") {
    const esc = (v: string) => v.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
    const header = `| ${TASK_EXPORT_COLUMNS.join(" | ")} |`;
    const sep = `| ${TASK_EXPORT_COLUMNS.map(() => "---").join(" | ")} |`;
    const lines = rows.map(
      (r) => `| ${TASK_EXPORT_COLUMNS.map((c) => esc(String(r[c] ?? ""))).join(" | ")} |`,
    );
    return [header, sep, ...lines].join("\n") + "\n";
  }
  const lines = rows.map((r) =>
    TASK_EXPORT_COLUMNS.map((c) => csvEscapeCell(String(r[c] ?? ""))).join(","),
  );
  return [TASK_EXPORT_COLUMNS.join(","), ...lines].join("\n") + "\n";
}

export const taskImportRowSchema = z.object({
  title: z.string(),
  kind: z.enum(TASK_KIND_VALUES).optional(),
  type: z.enum(TASK_TYPE_VALUES).optional(),
  priority: z.enum(TASK_PRIORITY_VALUES).optional(),
  assigneeId: z.string().optional(),
  dueDate: z.string().optional(),
  estimate: z
    .object({
      value: z.number().nonnegative(),
      unit: z.enum(ESTIMATE_UNIT_VALUES),
      uncertain: z.boolean(),
    })
    .optional(),
});
export type TaskImportRow = z.infer<typeof taskImportRowSchema>;

export interface TaskImportError {
  row: number;
  message: string;
}

export interface TaskImportResult {
  rows: TaskImportRow[];
  errors: TaskImportError[];
  totalRows: number;
}

export const taskImportRequestSchema = z.object({
  format: z.enum(TASK_EXPORT_FORMAT_VALUES),
  content: z.string().min(1).max(2_000_000),
});
export type TaskImportRequest = z.infer<typeof taskImportRequestSchema>;

export const taskImportPreviewSchema = z.object({
  format: z.enum(TASK_EXPORT_FORMAT_VALUES),
  totalRows: z.number(),
  validRows: z.number(),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
  rows: z.array(taskImportRowSchema),
});
export type TaskImportPreview = z.infer<typeof taskImportPreviewSchema>;

function recordsFromTable(table: string[][]): Record<string, string>[] {
  if (table.length === 0) return [];
  const header = (table[0] ?? []).map((h) => h.trim());
  return table.slice(1).map((cells) => {
    const rec: Record<string, string> = {};
    header.forEach((h, i) => {
      rec[h] = (cells[i] ?? "").trim();
    });
    return rec;
  });
}

function recordsFromMarkdown(text: string): Record<string, string>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("|") && l.endsWith("|"));
  if (lines.length === 0) return [];
  const split = (line: string): string[] => {
    const inner = line.slice(1, -1);
    const cells: string[] = [];
    let cur = "";
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i] ?? "";
      if (ch === "\\" && inner[i + 1] === "|") {
        cur += "|";
        i++;
      } else if (ch === "|") {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };
  const header = split(lines[0] ?? "");
  const dataLines = lines
    .slice(1)
    .filter((l) => split(l).some((c) => c !== "" && !/^:?-+:?$/.test(c)));
  return dataLines.map((l) => {
    const cells = split(l);
    const rec: Record<string, string> = {};
    header.forEach((h, i) => {
      rec[h] = cells[i] ?? "";
    });
    return rec;
  });
}

function normalizeImportRecord(
  rec: Record<string, unknown>,
  rowNum: number,
  errors: TaskImportError[],
): TaskImportRow | null {
  const get = (k: string): string => {
    const v = rec[k];
    return v === undefined || v === null ? "" : String(v).trim();
  };
  const title = get("title");
  if (!title) {
    errors.push({ row: rowNum, message: "title is required" });
    return null;
  }
  const row: TaskImportRow = { title };
  const kind = get("kind");
  if (kind) {
    if ((TASK_KIND_VALUES as readonly string[]).includes(kind))
      row.kind = kind as TaskImportRow["kind"];
    else errors.push({ row: rowNum, message: `invalid kind "${kind}"` });
  }
  const type = get("type");
  if (type) {
    if ((TASK_TYPE_VALUES as readonly string[]).includes(type))
      row.type = type as TaskImportRow["type"];
    else errors.push({ row: rowNum, message: `invalid type "${type}"` });
  }
  const priority = get("priority");
  if (priority) {
    if ((TASK_PRIORITY_VALUES as readonly string[]).includes(priority))
      row.priority = priority as TaskImportRow["priority"];
    else errors.push({ row: rowNum, message: `invalid priority "${priority}"` });
  }
  const status = get("status");
  if (status && !(TASK_STATUS_VALUES as readonly string[]).includes(status)) {
    errors.push({ row: rowNum, message: `invalid status "${status}"` });
  }
  const assigneeId = get("assigneeId");
  if (assigneeId) row.assigneeId = assigneeId;
  const dueDate = get("dueDate");
  if (dueDate) {
    if (/^\d{4}-\d{2}-\d{2}/.test(dueDate)) row.dueDate = dueDate;
    else
      errors.push({ row: rowNum, message: `invalid dueDate "${dueDate}" (expected YYYY-MM-DD)` });
  }
  const estValue = get("estimateValue");
  const estUnit = get("estimateUnit");
  const estUncertain = get("estimateUncertain");
  const nested = rec["estimate"] as
    { value?: unknown; unit?: unknown; uncertain?: unknown } | undefined;
  const rawValue = estValue || (nested ? String(nested.value ?? "") : "");
  const rawUnit = estUnit || (nested ? String(nested.unit ?? "") : "");
  const rawUncertain = estUncertain || (nested ? String(nested.uncertain ?? "") : "");
  if (rawValue !== "") {
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value < 0) {
      errors.push({ row: rowNum, message: `invalid estimateValue "${rawValue}"` });
    } else if (rawUnit && !(ESTIMATE_UNIT_VALUES as readonly string[]).includes(rawUnit)) {
      errors.push({ row: rowNum, message: `invalid estimateUnit "${rawUnit}"` });
    } else {
      row.estimate = {
        value,
        unit: (rawUnit || "HOURS") as TaskImportRow["estimate"] extends
          { unit: infer U } | undefined
          ? U
          : never,
        uncertain: rawUncertain === "true",
      };
    }
  }
  return row;
}

export function parseTaskImport(format: TaskExportFormat, text: string): TaskImportResult {
  const errors: TaskImportError[] = [];
  let records: Record<string, unknown>[] = [];
  if (format === "json") {
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        return {
          rows: [],
          errors: [{ row: 0, message: "JSON import must be an array of objects" }],
          totalRows: 0,
        };
      }
      records = parsed.map((r) =>
        r && typeof r === "object" ? (r as Record<string, unknown>) : {},
      );
    } catch (e) {
      return {
        rows: [],
        errors: [
          { row: 0, message: `invalid JSON: ${e instanceof Error ? e.message : "parse error"}` },
        ],
        totalRows: 0,
      };
    }
  } else if (format === "md") {
    records = recordsFromMarkdown(text);
  } else {
    records = recordsFromTable(parseCsvText(text));
  }
  const rows: TaskImportRow[] = [];
  records.forEach((rec, i) => {
    const normalized = normalizeImportRecord(rec, i + 1, errors);
    if (normalized && normalized.title) rows.push(normalized);
  });
  const errorRows = new Set(errors.map((e) => e.row));
  const validRows = rows.filter((_, i) => !errorRows.has(i + 1));
  return { rows: validRows, errors, totalRows: records.length };
}

// --- Integration contracts (3.10.22, contracts only — no live sync) ---

export const INTEGRATION_PROVIDER_VALUES = ["JIRA", "LINEAR", "GITHUB", "CUSTOM"] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDER_VALUES)[number];

export const INTEGRATION_STATE_VALUES = [
  "NOT_CONNECTED",
  "CONNECTING",
  "CONNECTED",
  "SYNCING",
  "ERROR",
  "DISCONNECTED",
] as const;
export type IntegrationState = (typeof INTEGRATION_STATE_VALUES)[number];

const INTEGRATION_TRANSITIONS: Record<IntegrationState, readonly IntegrationState[]> = {
  NOT_CONNECTED: ["CONNECTING"],
  CONNECTING: ["CONNECTED", "ERROR", "DISCONNECTED"],
  CONNECTED: ["SYNCING", "ERROR", "DISCONNECTED"],
  SYNCING: ["CONNECTED", "ERROR", "DISCONNECTED"],
  ERROR: ["CONNECTING", "DISCONNECTED"],
  DISCONNECTED: ["CONNECTING"],
};

export function canTransitionIntegration(from: IntegrationState, to: IntegrationState): boolean {
  if (from === to) return true;
  return (INTEGRATION_TRANSITIONS[from] ?? []).includes(to);
}

export const integrationContractDtoSchema = z.object({
  id: z.string(),
  provider: z.enum(INTEGRATION_PROVIDER_VALUES),
  externalProjectKey: z.string(),
  state: z.enum(INTEGRATION_STATE_VALUES),
  fieldOwnership: z.record(z.string(), z.string()),
  lastSyncedRevision: z.number().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type IntegrationContractDto = z.infer<typeof integrationContractDtoSchema>;

export const createIntegrationContractRequestSchema = z.object({
  provider: z.enum(INTEGRATION_PROVIDER_VALUES),
  externalProjectKey: z.string().min(1).max(100),
  fieldOwnership: z.record(z.string(), z.string()).optional(),
});
export type CreateIntegrationContractRequest = z.infer<
  typeof createIntegrationContractRequestSchema
>;

export const updateIntegrationContractRequestSchema = z
  .object({
    state: z.enum(INTEGRATION_STATE_VALUES).optional(),
    externalProjectKey: z.string().min(1).max(100).optional(),
    fieldOwnership: z.record(z.string(), z.string()).optional(),
    lastSyncedRevision: z.number().int().nonnegative().nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "at least one field is required" });
export type UpdateIntegrationContractRequest = z.infer<
  typeof updateIntegrationContractRequestSchema
>;

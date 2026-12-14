import type { FieldDiff, TextDiff } from "@onesource/shared";

/**
 * Phase 2.10.2 diff engine. Pure functions, no database.
 * JSON diff walks nested objects by dotted path. Arrays compare whole.
 * Text diff is a line-based LCS diff. Values are truncated for storage safety.
 */

const MAX_VALUE_CHARS = 500;
const MAX_LINES = 2000;

function truncate(value: unknown): unknown {
  if (typeof value === "string" && value.length > MAX_VALUE_CHARS) {
    return value.slice(0, MAX_VALUE_CHARS) + "...[truncated]";
  }
  if (value && typeof value === "object") {
    const text = JSON.stringify(value);
    if (text.length > MAX_VALUE_CHARS) {
      return text.slice(0, MAX_VALUE_CHARS) + "...[truncated]";
    }
  }
  return value === undefined ? null : value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function diffJson(
  before: unknown,
  after: unknown,
  path = "",
  out: FieldDiff[] = [],
): FieldDiff[] {
  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys) {
      diffJson(before[key], after[key], path ? `${path}.${key}` : key, out);
    }
    return out;
  }
  const b = before === undefined ? null : before;
  const a = after === undefined ? null : after;
  if (JSON.stringify(b) !== JSON.stringify(a)) {
    out.push({ path: path || "(root)", before: truncate(b), after: truncate(a) });
  }
  return out;
}

/** Entity diff: title, status, then payload fields under `payload.`. */
export function diffEntity(
  before: { title: string; status: string; payload: Record<string, unknown> },
  after: { title: string; status: string; payload: Record<string, unknown> },
): FieldDiff[] {
  const fields: FieldDiff[] = [];
  if (before.title !== after.title) {
    fields.push({ path: "title", before: truncate(before.title), after: truncate(after.title) });
  }
  if (before.status !== after.status) {
    fields.push({ path: "status", before: before.status, after: after.status });
  }
  for (const diff of diffJson(before.payload, after.payload)) {
    fields.push({ path: `payload.${diff.path}`, before: diff.before, after: diff.after });
  }
  return fields;
}

/** Artifact header diff: title, status, content format. Content uses the text diff. */
export function diffArtifactFields(
  before: { title: string; status: string; contentFormat: string },
  after: { title: string; status: string; contentFormat: string },
): FieldDiff[] {
  const fields: FieldDiff[] = [];
  if (before.title !== after.title) {
    fields.push({ path: "title", before: truncate(before.title), after: truncate(after.title) });
  }
  if (before.status !== after.status) {
    fields.push({ path: "status", before: before.status, after: after.status });
  }
  if (before.contentFormat !== after.contentFormat) {
    fields.push({
      path: "contentFormat",
      before: before.contentFormat,
      after: after.contentFormat,
    });
  }
  return fields;
}

/** Line-based LCS text diff. Lines are capped for very large content. */
export function diffText(beforeText: string, afterText: string): TextDiff {
  if (beforeText === afterText) return { addedLines: [], removedLines: [] };
  const beforeLines = beforeText.split("\n").slice(0, MAX_LINES);
  const afterLines = afterText.split("\n").slice(0, MAX_LINES);
  const m = beforeLines.length;
  const n = afterLines.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i]![j] =
        beforeLines[i] === afterLines[j]
          ? (dp[i + 1]![j + 1] ?? 0) + 1
          : Math.max(dp[i + 1]![j] ?? 0, dp[i]![j + 1] ?? 0);
    }
  }
  const addedLines: string[] = [];
  const removedLines: string[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (beforeLines[i] === afterLines[j]) {
      i++;
      j++;
    } else if ((dp[i + 1]![j] ?? 0) >= (dp[i]![j + 1] ?? 0)) {
      removedLines.push(beforeLines[i] ?? "");
      i++;
    } else {
      addedLines.push(afterLines[j] ?? "");
      j++;
    }
  }
  while (i < m) {
    removedLines.push(beforeLines[i] ?? "");
    i++;
  }
  while (j < n) {
    addedLines.push(afterLines[j] ?? "");
    j++;
  }
  return { addedLines, removedLines };
}

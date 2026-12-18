import type { JSX } from "react";
import type { MarketSizingFigure, ResearchSessionStatus } from "@onesource/shared";
import { cn } from "@/lib/utils";
import { STATUS_STYLE } from "@/components/ide/research/research-constants";

/** 3.5.20: small formatting helpers + StatusChip, extracted from the workspace. */

export function StatusChip({ status }: { status: ResearchSessionStatus }): JSX.Element {
  return (
    <span
      className={cn("rounded px-1.5 py-0.5 text-xs font-medium", STATUS_STYLE[status])}
      data-research-status={status}
    >
      {status.replace("_", " ")}
    </span>
  );
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

/** 3.5.9: human-readable sizing amount ("—" when unsupported). */
export function formatFigureAmount(figure: MarketSizingFigure | null): string {
  if (!figure || figure.amount === null) return "—";
  const amount = figure.amount.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return figure.currency ? `${figure.currency} ${amount}` : amount;
}

/** 3.5.8: one-line summary of a runtime step's detail payload. */
export function summarizeStepDetail(detail: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof detail.query === "string") parts.push(`“${detail.query}”`);
  if (typeof detail.url === "string") parts.push(detail.url);
  if (typeof detail.sourceId === "string") parts.push(`source ${detail.sourceId.slice(0, 8)}`);
  if (typeof detail.claimsCreated === "number") parts.push(`${detail.claimsCreated} claims`);
  if (typeof detail.satisfied === "boolean")
    parts.push(detail.satisfied ? "coverage satisfied" : "coverage not yet satisfied");
  if (typeof detail.checked === "number")
    parts.push(
      `${detail.checked} verified${typeof detail.drifted === "number" ? `, ${detail.drifted} drifted` : ""}`,
    );
  if (typeof detail.findingsDrafted === "number")
    parts.push(`${detail.findingsDrafted} findings drafted`);
  if (Array.isArray(detail.queries)) parts.push(`${detail.queries.length} refinement queries`);
  if (typeof detail.note === "string") parts.push(detail.note);
  if (typeof detail.reason === "string") parts.push(detail.reason);
  if (typeof detail.error === "string") parts.push(detail.error);
  const text = parts.join(" · ");
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

"use client";

import { useEffect, useRef, useState, type JSX } from "react";
import type { PresentationExportFormat, PresentationExportJobDto } from "@onesource/shared";
import {
  createPresentationExport,
  downloadPresentationExport,
  getPresentationExport,
} from "@/lib/api/presentations";

/**
 * Stage 3.13.20: export panel — format picker, idempotent job
 * creation, status polling, and blob download of the finished
 * artifact (PPTX / PDF / PNG / SVG / JSON).
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 12,
  background: "transparent",
  color: "inherit",
};

const FORMATS: PresentationExportFormat[] = ["PPTX", "PDF", "PNG", "SVG", "JSON"];

interface ExportPanelProps {
  deckId: string;
}

export function ExportPanel({ deckId }: ExportPanelProps): JSX.Element {
  const [format, setFormat] = useState<PresentationExportFormat>("PPTX");
  const [job, setJob] = useState<PresentationExportJobDto | null>(null);
  const [busyLocal, setBusyLocal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setJob(null);
    setError(null);
  }, [deckId]);

  const poll = async (exportId: string) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (!mountedRef.current) return;
      try {
        const next = await getPresentationExport(deckId, exportId);
        if (!mountedRef.current) return;
        setJob(next);
        if (next.status !== "QUEUED") return;
      } catch {
        return;
      }
    }
  };

  const start = async () => {
    setBusyLocal(true);
    setError(null);
    try {
      const created = await createPresentationExport(deckId, { format });
      if (!mountedRef.current) return;
      setJob(created);
      if (created.status === "QUEUED") void poll(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current) setBusyLocal(false);
    }
  };

  const download = async () => {
    if (!job) return;
    setBusyLocal(true);
    setError(null);
    try {
      const { blob, filename } = await downloadPresentationExport(deckId, job.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename ?? job.fileName ?? `presentation-export.${format.toLowerCase()}`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current) setBusyLocal(false);
    }
  };

  return (
    <section aria-label="Export presentation" className="flex flex-col gap-2 border-t pt-2">
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        EXPORT
      </h3>
      <div className="flex flex-wrap items-center gap-1">
        <select
          aria-label="Export format"
          style={inputStyle}
          value={format}
          onChange={(e) => setFormat(e.target.value as PresentationExportFormat)}
        >
          {FORMATS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal}
          aria-label="Export deck"
          onClick={() => void start()}
        >
          Export deck
        </button>
      </div>

      {job ? (
        <div className="text-xs">
          <p role="status">
            {job.format} export: {job.status}
            {job.status === "COMPLETED" && job.fileName
              ? ` — ${job.fileName}${job.sizeBytes ? ` (${job.sizeBytes} bytes)` : ""}`
              : ""}
          </p>
          {job.status === "FAILED" && job.error ? (
            <p style={{ color: "#b91c1c" }}>{job.error}</p>
          ) : null}
          {job.status === "FAILED" ? (
            <button
              type="button"
              style={btnStyle}
              disabled={busyLocal}
              aria-label="Retry export"
              onClick={() => void start()}
            >
              Retry export
            </button>
          ) : null}
          {job.status === "COMPLETED" ? (
            <button
              type="button"
              style={btnStyle}
              disabled={busyLocal}
              aria-label="Download export"
              onClick={() => void download()}
            >
              Download export
            </button>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p className="text-xs" role="alert" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}

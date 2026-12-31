"use client";

import { useState } from "react";
import type { RoadmapTemplateKey } from "@onesource/shared";
import {
  applyRoadmapTemplate,
  createRoadmapFromRequirements,
  duplicateRoadmap,
  importRoadmapItems,
} from "@/lib/api/roadmaps";

const TEMPLATE_KEYS: RoadmapTemplateKey[] = [
  "NOW_NEXT_LATER",
  "QUARTERLY",
  "MVP",
  "RELEASE",
  "GOAL_BASED",
  "FEATURE",
  "TECHNOLOGY",
  "EXPERIMENT",
  "PRODUCT_LAUNCH",
];

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 13,
  background: "transparent",
  color: "inherit",
  width: "100%",
};

const labelStyle: React.CSSProperties = { color: "var(--on-surface-variant)" };

/**
 * Stage 3.9.4 creation paths: built-in templates, create-from-approved-
 * requirements, duplicate, JSON import. All manual — no AI involved.
 */
export function RoadmapsCreationPanel({
  projectId,
  selectedRoadmapId,
  onChanged,
}: {
  projectId: string;
  selectedRoadmapId: string | null;
  onChanged: () => void | Promise<void>;
}) {
  const [templateKey, setTemplateKey] = useState<RoadmapTemplateKey>("MVP");
  const [templateTitle, setTemplateTitle] = useState("");
  const [baselineTitle, setBaselineTitle] = useState("Roadmap from baseline");
  const [importJson, setImportJson] = useState(
    '{"items":[{"title":"Imported epic","itemType":"INITIATIVE"}]}',
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setError(null);
    try {
      setMessage(await fn());
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Roadmap creation"
      style={{
        border: "1px solid var(--outline-variant)",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <h4 className="text-sm font-semibold">Create roadmap</h4>
      {message ? (
        <p role="status" className="text-sm" style={labelStyle}>
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}

      <label className="text-sm" style={labelStyle}>
        Template roadmap title
        <input
          aria-label="Template roadmap title"
          style={inputStyle}
          value={templateTitle}
          onChange={(e) => setTemplateTitle(e.target.value)}
          placeholder="e.g. MVP launch plan"
        />
      </label>
      <label className="text-sm" style={labelStyle}>
        Template key
        <select
          aria-label="Template key"
          style={inputStyle}
          value={templateKey}
          onChange={(e) => setTemplateKey(e.target.value as RoadmapTemplateKey)}
        >
          {TEMPLATE_KEYS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="text-sm font-semibold"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const created = await applyRoadmapTemplate(projectId, {
              title: templateTitle.trim() || `${templateKey} roadmap`,
              templateKey,
            });
            return `Created template roadmap "${created.title}"`;
          })
        }
      >
        Apply template
      </button>

      <label className="text-sm" style={labelStyle}>
        From baseline title
        <input
          aria-label="From baseline title"
          style={inputStyle}
          value={baselineTitle}
          onChange={(e) => setBaselineTitle(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="text-sm font-semibold"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const created = await createRoadmapFromRequirements(projectId, {
              title: baselineTitle.trim() || "Roadmap from baseline",
            });
            return `Created "${created.title}" from approved requirements`;
          })
        }
      >
        Create from requirements
      </button>

      <button
        type="button"
        className="text-sm font-semibold"
        disabled={busy || !selectedRoadmapId}
        onClick={() =>
          void run(async () => {
            if (!selectedRoadmapId) return "Select a roadmap first.";
            const copy = await duplicateRoadmap(selectedRoadmapId, {});
            return `Duplicated roadmap as "${copy.title}"`;
          })
        }
      >
        Duplicate roadmap
      </button>

      <label className="text-sm" style={labelStyle}>
        Import items JSON
        <textarea
          aria-label="Import items JSON"
          style={{ ...inputStyle, minHeight: 56 }}
          value={importJson}
          onChange={(e) => setImportJson(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="text-sm font-semibold"
        disabled={busy || !selectedRoadmapId}
        onClick={() =>
          void run(async () => {
            if (!selectedRoadmapId) return "Select a roadmap first.";
            let parsed: unknown;
            try {
              parsed = JSON.parse(importJson) as unknown;
            } catch {
              throw new Error("Import JSON is not valid JSON.");
            }
            const created = await importRoadmapItems(
              selectedRoadmapId,
              parsed as Parameters<typeof importRoadmapItems>[1],
            );
            return `Imported ${created.length} item(s)`;
          })
        }
      >
        Import items
      </button>
    </section>
  );
}

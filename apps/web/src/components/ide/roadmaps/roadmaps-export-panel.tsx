"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  RoadmapBaselineDto,
  RoadmapExportAudience,
  RoadmapExportFormat,
  RoadmapShareDto,
} from "@onesource/shared";
import {
  createRoadmapShare,
  downloadRoadmapExport,
  listRoadmapBaselines,
  listRoadmapShares,
  revokeRoadmapShare,
} from "@/lib/api/roadmaps";

/**
 * Stage 3.9.19 export & share panel: audience/format/source export
 * downloads (canonical or baseline) and share-link management
 * (plaintext token shown once at creation, then only status).
 */
export function RoadmapsExportPanel(props: { roadmapId: string | null }) {
  const { roadmapId } = props;
  const [format, setFormat] = useState<RoadmapExportFormat>("JSON");
  const [audience, setAudience] = useState<RoadmapExportAudience>("ENGINEERING");
  const [baselineId, setBaselineId] = useState("");
  const [baselines, setBaselines] = useState<RoadmapBaselineDto[]>([]);
  const [shares, setShares] = useState<RoadmapShareDto[]>([]);
  const [lastToken, setLastToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!roadmapId) {
      setBaselines([]);
      setShares([]);
      return;
    }
    try {
      setBaselines(await listRoadmapBaselines(roadmapId));
    } catch {
      setBaselines([]);
    }
    try {
      setShares(await listRoadmapShares(roadmapId));
    } catch {
      setShares([]);
    }
  }, [roadmapId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!roadmapId) return null;

  async function download() {
    if (!roadmapId) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { blob, filename } = await downloadRoadmapExport(roadmapId, {
        format,
        audience,
        baselineId: baselineId || undefined,
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(url);
      setMessage(`Downloaded ${filename}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(false);
    }
  }

  async function createShare() {
    if (!roadmapId) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createRoadmapShare(roadmapId, {});
      setLastToken(created.token);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Share creation failed");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(shareId: string) {
    if (!roadmapId) return;
    setBusy(true);
    setError(null);
    try {
      await revokeRoadmapShare(roadmapId, shareId);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Revoke failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Roadmap export and sharing"
      style={{
        borderTop: "1px solid var(--outline-variant)",
        padding: "12px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <h3 style={{ margin: 0, fontSize: 14 }}>Export & share</h3>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 12 }}>
          Format{" "}
          <select
            aria-label="Export format"
            value={format}
            onChange={(e) => setFormat(e.target.value as RoadmapExportFormat)}
          >
            <option value="JSON">JSON</option>
            <option value="CSV">CSV</option>
            <option value="SVG">SVG</option>
          </select>
        </label>
        <label style={{ fontSize: 12 }}>
          Audience{" "}
          <select
            aria-label="Export audience"
            value={audience}
            onChange={(e) => setAudience(e.target.value as RoadmapExportAudience)}
          >
            <option value="EXECUTIVE">Executive</option>
            <option value="ENGINEERING">Engineering</option>
            <option value="RELEASE">Release</option>
          </select>
        </label>
        <label style={{ fontSize: 12 }}>
          Source{" "}
          <select
            aria-label="Export source"
            value={baselineId}
            onChange={(e) => setBaselineId(e.target.value)}
          >
            <option value="">Canonical</option>
            {baselines.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => void download()} disabled={busy}>
          {busy ? "Working…" : "Download export"}
        </button>
      </div>
      {error ? (
        <p role="alert" style={{ color: "var(--danger, #c00)", margin: 0, fontSize: 12 }}>
          {error}
        </p>
      ) : null}
      {message ? <p style={{ margin: 0, fontSize: 12 }}>{message}</p> : null}

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <strong style={{ fontSize: 12 }}>Share links</strong>
          <button type="button" onClick={() => void createShare()} disabled={busy}>
            Create share link
          </button>
        </div>
        {lastToken ? (
          <p style={{ margin: 0, fontSize: 12 }}>
            Share token (shown once): <code>{lastToken}</code>
          </p>
        ) : null}
        {shares.length === 0 ? (
          <p style={{ margin: 0, fontSize: 12, color: "var(--on-surface-variant)" }}>
            No share links yet.
          </p>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
            {shares.map((s) => (
              <li key={s.id}>
                {s.status} · created {s.createdAt.slice(0, 10)}
                {s.expiresAt ? ` · expires ${s.expiresAt.slice(0, 10)}` : ""}
                {s.status === "ACTIVE" ? (
                  <>
                    {" "}
                    <button type="button" disabled={busy} onClick={() => void revoke(s.id)}>
                      Revoke
                    </button>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

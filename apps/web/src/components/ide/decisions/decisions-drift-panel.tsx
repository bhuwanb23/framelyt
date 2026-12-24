"use client";

import { useCallback, useEffect, useState } from "react";
import type { DriftFinding } from "@onesource/shared";
import {
  acknowledgeDriftFinding,
  listDriftFindings,
  resolveDriftFinding,
  scanDrift,
} from "../../../lib/api/decisions";

const KIND_LABEL: Record<string, string> = {
  STALE_REFERENCE: "Stale reference",
  EXCLUDED_ITEM_IN_ROADMAP: "Excluded item in roadmap",
  ACTIVE_TASK_ON_SUPERSEDED: "Active task on superseded decision",
  CONTRADICTORY_APPROVALS: "Contradictory approvals",
};

export function DecisionsDriftPanel({ projectId }: { projectId: string }) {
  const [findings, setFindings] = useState<DriftFinding[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setFindings(await listDriftFindings(projectId));
    } catch {
      setFindings([]);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  async function scan() {
    await run(async () => {
      const res = await scanDrift(projectId);
      setFindings(res.findings);
      setMessage(
        res.created > 0
          ? `Scan complete: ${res.created} new finding(s)`
          : "Scan complete: no new findings",
      );
    });
  }

  async function act(id: string, action: "acknowledge" | "resolve") {
    await run(async () => {
      if (action === "acknowledge") await acknowledgeDriftFinding(id);
      else await resolveDriftFinding(id);
      await load();
    });
  }

  const open = findings.filter((f) => f.status !== "RESOLVED");

  return (
    <section aria-label="Drift findings" className="space-y-3">
      <div className="flex items-center gap-3">
        <div>
          <h3 className="text-sm font-semibold">Drift &amp; conflicts</h3>
          <p className="text-xs text-muted-foreground">
            Deterministic checks between approved decisions and artifacts. Findings never rewrite
            anything — acknowledge or resolve them here.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void scan()}
          className="ml-auto rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
        >
          Scan for drift
        </button>
      </div>
      {message ? <p className="text-sm">{message}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {open.length === 0 ? (
        <p className="text-sm text-muted-foreground">No open drift findings.</p>
      ) : (
        <ul className="space-y-2">
          {open.map((f) => (
            <li key={f.id} className="rounded-md border p-3 text-sm">
              <p>
                <strong>{KIND_LABEL[f.kind] ?? f.kind}</strong>
                <span className="ml-2 text-xs text-muted-foreground">
                  {f.status} · {new Date(f.detectedAt).toLocaleDateString()}
                </span>
              </p>
              <p className="mt-1">{f.summary}</p>
              <div className="mt-2 flex gap-2">
                {f.status === "OPEN" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act(f.id, "acknowledge")}
                    className="rounded-md border px-2 py-1 text-xs disabled:opacity-50"
                  >
                    Acknowledge
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act(f.id, "resolve")}
                  className="rounded-md border px-2 py-1 text-xs disabled:opacity-50"
                >
                  Resolve
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

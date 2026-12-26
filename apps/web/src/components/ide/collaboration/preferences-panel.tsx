"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { CollaborationPreferenceDto } from "@onesource/shared";
import {
  getCollaborationPreferences,
  updateCollaborationPreferences,
} from "@/lib/api/collaboration";

// Stage 3.15.21: collaboration preferences — quiet hours, presence
// visibility, muted notification kinds. Persisted server-side via
// /notifications/preferences and honored by the engine + realtime.

const MUTABLE_KINDS = [
  "comment.mentioned",
  "review.requested",
  "review.decided",
  "task.assigned",
] as const;

export function PreferencesPanel(): JSX.Element {
  const [prefs, setPrefs] = useState<CollaborationPreferenceDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getCollaborationPreferences()
      .then(setPrefs)
      .catch(() => setError("Failed to load preferences"));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(patch: Parameters<typeof updateCollaborationPreferences>[0]): Promise<void> {
    setError(null);
    // Optimistic update: controlled inputs must not snap back while
    // the PATCH is in flight (parent re-renders would revert them).
    setPrefs((prev) =>
      prev
        ? {
            ...prev,
            ...patch,
            quietHours: patch.quietHours
              ? { ...prev.quietHours, ...patch.quietHours }
              : prev.quietHours,
          }
        : prev,
    );
    try {
      setPrefs(await updateCollaborationPreferences(patch));
    } catch {
      setError("Failed to save preferences");
      load();
    }
  }

  if (!prefs) {
    return (
      <p data-testid="preferences-loading" className="text-xs" style={{ color: "var(--muted)" }}>
        {error ?? "Loading preferences…"}
      </p>
    );
  }

  return (
    <div data-testid="preferences-panel" className="flex flex-col gap-2 text-xs">
      {error ? (
        <p data-testid="preferences-error" className="text-red-500">
          {error}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          data-testid="pref-presence-visible"
          checked={prefs.presenceVisible}
          onChange={(e) => void save({ presenceVisible: e.target.checked })}
        />
        Show my presence to collaborators
      </div>
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          data-testid="pref-quiet-enabled"
          checked={prefs.quietHours.enabled}
          onChange={(e) =>
            void save({ quietHours: { ...prefs.quietHours, enabled: e.target.checked } })
          }
        />
        Quiet hours
      </div>
      {prefs.quietHours.enabled ? (
        <div className="flex items-center gap-1" data-testid="pref-quiet-window">
          <input
            aria-label="Quiet hours start"
            data-testid="pref-quiet-start"
            className="w-20 rounded border px-1 py-0.5"
            value={prefs.quietHours.start}
            onChange={(e) =>
              setPrefs({ ...prefs, quietHours: { ...prefs.quietHours, start: e.target.value } })
            }
            onBlur={() => void save({ quietHours: prefs.quietHours })}
          />
          →
          <input
            aria-label="Quiet hours end"
            data-testid="pref-quiet-end"
            className="w-20 rounded border px-1 py-0.5"
            value={prefs.quietHours.end}
            onChange={(e) =>
              setPrefs({ ...prefs, quietHours: { ...prefs.quietHours, end: e.target.value } })
            }
            onBlur={() => void save({ quietHours: prefs.quietHours })}
          />
          <span>(UTC)</span>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <p className="font-medium">Mute notification kinds</p>
        {MUTABLE_KINDS.map((kind) => {
          const muted = prefs.mutedKinds.includes(kind);
          return (
            <div key={kind} className="flex items-center gap-2">
              <input
                type="checkbox"
                data-testid="pref-mute-kind"
                data-kind={kind}
                checked={muted}
                onChange={(e) =>
                  void save({
                    mutedKinds: e.target.checked
                      ? [...prefs.mutedKinds, kind]
                      : prefs.mutedKinds.filter((k) => k !== kind),
                  })
                }
              />
              {kind}
            </div>
          );
        })}
      </div>
    </div>
  );
}

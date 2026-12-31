"use client";

import {
  useCallback,
  useEffect,
  useState,
  type Dispatch,
  type JSX,
  type SetStateAction,
} from "react";
import type { CollaborationPreferenceDto } from "@onesource/shared";
import {
  getCollaborationPreferences,
  updateCollaborationPreferences,
} from "@/lib/api/collaboration";

/**
 * Wave 5 (doc 23): the collaboration-preferences logic + fields, shared
 * by the sidebar Preferences slot (PreferencesPanel) and the /settings
 * page (Notifications / Presence / Collaboration defaults sections) so
 * both surfaces drive the same user-scoped DTO with one optimistic-save
 * implementation.
 */

export const MUTABLE_KINDS = [
  "comment.mentioned",
  "review.requested",
  "review.decided",
  "task.assigned",
] as const;

export type SavePreferences = (patch: Partial<CollaborationPreferenceDto>) => Promise<void>;

export interface PreferencesState {
  prefs: CollaborationPreferenceDto;
  error: string | null;
  save: SavePreferences;
  setPrefs: Dispatch<SetStateAction<CollaborationPreferenceDto | null>>;
}

export function useCollaborationPreferences(): {
  prefs: CollaborationPreferenceDto | null;
  error: string | null;
  save: SavePreferences;
  setPrefs: Dispatch<SetStateAction<CollaborationPreferenceDto | null>>;
} {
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

  const save: SavePreferences = useCallback(
    async (patch) => {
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
    },
    [load],
  );

  return { prefs, error, save, setPrefs };
}

export function PresencePreferenceField({ state }: { state: PreferencesState }): JSX.Element {
  const { prefs, save } = state;
  return (
    <div className="flex items-center gap-2">
      <input
        type="checkbox"
        data-testid="pref-presence-visible"
        checked={prefs.presenceVisible}
        onChange={(e) => void save({ presenceVisible: e.target.checked })}
      />
      Show my presence to collaborators
    </div>
  );
}

export function QuietHoursFields({ state }: { state: PreferencesState }): JSX.Element {
  const { prefs, save, setPrefs } = state;
  return (
    <div className="flex flex-col gap-2">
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
            className="w-20 rounded-lg border border-outline-variant bg-surface-container-lowest px-1 py-0.5"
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
            className="w-20 rounded-lg border border-outline-variant bg-surface-container-lowest px-1 py-0.5"
            value={prefs.quietHours.end}
            onChange={(e) =>
              setPrefs({ ...prefs, quietHours: { ...prefs.quietHours, end: e.target.value } })
            }
            onBlur={() => void save({ quietHours: prefs.quietHours })}
          />
          <span>(UTC)</span>
        </div>
      ) : null}
    </div>
  );
}

export function MutedKindsFields({ state }: { state: PreferencesState }): JSX.Element {
  const { prefs, save } = state;
  return (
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
  );
}

export function DefaultDueDaysField({ state }: { state: PreferencesState }): JSX.Element {
  const { prefs, save, setPrefs } = state;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="pref-default-due-days" className="font-medium">
        Default review due days
      </label>
      <input
        id="pref-default-due-days"
        type="number"
        min={0}
        max={90}
        data-testid="pref-default-due-days"
        aria-label="Default review due days"
        className="w-28 rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1"
        value={prefs.defaultDueDays ?? ""}
        placeholder="No default"
        onChange={(e) => {
          const raw = e.target.value;
          const parsed = raw === "" ? null : Math.max(0, Math.min(90, Number(raw) || 0));
          setPrefs({ ...prefs, defaultDueDays: parsed });
        }}
        onBlur={() => void save({ defaultDueDays: prefs.defaultDueDays })}
      />
      <p className="text-on-surface-variant">
        New review requests without an explicit due date use this many days. Leave empty for no
        default.
      </p>
    </div>
  );
}

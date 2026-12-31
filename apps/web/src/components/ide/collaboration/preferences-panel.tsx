"use client";

import type { JSX } from "react";
import {
  MutedKindsFields,
  PresencePreferenceField,
  QuietHoursFields,
  useCollaborationPreferences,
} from "./preferences-fields";

// Stage 3.15.21: collaboration preferences — quiet hours, presence
// visibility, muted notification kinds. Persisted server-side via
// /notifications/preferences and honored by the engine + realtime.
// Wave 5 (doc 23): logic/fields live in preferences-fields.tsx, shared
// with the /settings page; this slot keeps its pref-* contracts.

export function PreferencesPanel(): JSX.Element {
  const { prefs, error, save, setPrefs } = useCollaborationPreferences();

  if (!prefs) {
    return (
      <p data-testid="preferences-loading" className="text-xs text-on-surface-variant">
        {error ?? "Loading preferences…"}
      </p>
    );
  }

  const state = { prefs, error, save, setPrefs };

  return (
    <div data-testid="preferences-panel" className="flex flex-col gap-2 text-xs">
      {error ? (
        <p data-testid="preferences-error" className="text-error">
          {error}
        </p>
      ) : null}
      <PresencePreferenceField state={state} />
      <QuietHoursFields state={state} />
      <MutedKindsFields state={state} />
    </div>
  );
}

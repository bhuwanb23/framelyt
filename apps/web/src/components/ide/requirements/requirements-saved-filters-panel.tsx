"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  RequirementLifecycle,
  RequirementSavedFilterDto,
  RequirementScope,
} from "@onesource/shared";
import { createSavedFilter, deleteSavedFilter, listSavedFilters } from "@/lib/api/requirements";

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-muted-foreground";
const btnCls = "rounded border px-2.5 py-1 text-xs";

export interface NavigatorFilters {
  search: string;
  lifecycle: string;
  scope: string;
}

interface Props {
  projectId: string;
  filters: NavigatorFilters;
  onApply: (filters: NavigatorFilters) => void;
  refreshKey: string;
}

/**
 * Stage 3.8.20 saved filters: persist the navigator's current
 * search/lifecycle/scope state under a name and re-apply it later.
 * Filters are per-user (own rows only).
 */
export function RequirementsSavedFiltersPanel({ projectId, filters, onApply, refreshKey }: Props) {
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<RequirementSavedFilterDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSaved(await listSavedFilters(projectId));
    } catch {
      setSaved([]);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function save() {
    if (!name.trim()) {
      setError("Give the filter a name first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createSavedFilter(projectId, {
        name: name.trim(),
        search: filters.search.trim() || null,
        lifecycle: (filters.lifecycle || null) as RequirementLifecycle | null,
        scope: (filters.scope || null) as RequirementScope | null,
      });
      setName("");
      await load();
    } catch {
      setError("Could not save the filter — try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setError(null);
    try {
      await deleteSavedFilter(projectId, id);
      await load();
    } catch {
      setError("Could not delete the filter — try again.");
    }
  }

  return (
    <div aria-label="Saved filters" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Saved filters</h3>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <label className={labelCls} htmlFor="req-saved-filter-name">
        Saved filter name
      </label>
      <div className="flex items-center gap-2">
        <input
          id="req-saved-filter-name"
          className={inputCls}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="MVP must-haves"
        />
        <button type="button" className={btnCls} disabled={busy} onClick={() => void save()}>
          Save current filters
        </button>
      </div>
      {saved.length === 0 ? (
        <p className="text-xs text-muted-foreground">No saved filters yet.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {saved.map((f) => (
            <li key={f.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1">
                <span className="font-medium">{f.name}</span>{" "}
                <span className="text-xs text-muted-foreground">
                  {[f.search, f.lifecycle, f.scope].filter(Boolean).join(" · ") || "(all)"}
                </span>
              </span>
              <button
                type="button"
                className={btnCls}
                aria-label={`Apply filter ${f.name}`}
                onClick={() =>
                  onApply({
                    search: f.search ?? "",
                    lifecycle: f.lifecycle ?? "",
                    scope: f.scope ?? "",
                  })
                }
              >
                Apply
              </button>
              <button
                type="button"
                className={btnCls}
                aria-label={`Delete filter ${f.name}`}
                onClick={() => void remove(f.id)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

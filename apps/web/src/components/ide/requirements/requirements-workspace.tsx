"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  REQUIREMENT_LIFECYCLE_TRANSITIONS,
  type RequirementDto,
  type RequirementLifecycle,
  type RequirementType,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { createRequirement, listRequirements } from "@/lib/api/requirements";
import { RequirementsAgentPanel } from "./requirements-agent-panel";
import { RequirementsCapturePanel } from "./requirements-capture-panel";
import { RequirementsDedupePanel } from "./requirements-dedupe-panel";
import { RequirementsDependenciesPanel } from "./requirements-dependencies-panel";
import { RequirementsEditorPanel } from "./requirements-editor-panel";
import { RequirementsBranchesPanel } from "./requirements-branches-panel";
import { RequirementsBulkPanel } from "./requirements-bulk-panel";
import { RequirementsCommentsPanel } from "./requirements-comments-panel";
import { RequirementsExportPanel } from "./requirements-export-panel";
import { RequirementsSavedFiltersPanel } from "./requirements-saved-filters-panel";
import { RequirementsHierarchyPanel } from "./requirements-hierarchy-panel";
import { RequirementsBaselinePanel } from "./requirements-baseline-panel";
import { RequirementsHistoryPanel } from "./requirements-history-panel";
import { RequirementsImpactPanel } from "./requirements-impact-panel";
import { RequirementsPrioritizationPanel } from "./requirements-prioritization-panel";
import { RequirementsQualityPanel } from "./requirements-quality-panel";
import { RequirementsReviewPanel } from "./requirements-review-panel";
import { RequirementsScopeWarningsPanel } from "./requirements-scope-warnings-panel";
import { RequirementsTraceabilityPanel } from "./requirements-traceability-panel";
import { DecisionsLinkedPanel } from "../decisions/decisions-linked-panel";

const REQ_TYPES: RequirementType[] = [
  "BUSINESS",
  "USER",
  "FUNCTIONAL",
  "NONFUNCTIONAL",
  "TECHNICAL_CONSTRAINT",
  "COMPLIANCE",
  "INTEGRATION",
  "DATA",
];
const LIFECYCLES = Object.keys(REQUIREMENT_LIFECYCLE_TRANSITIONS) as RequirementLifecycle[];
const PRIORITIES = ["", "MUST", "SHOULD", "COULD", "WONT"] as const;
const SCOPES = ["IN_SCOPE", "OUT_OF_SCOPE", "CANDIDATE", "DEFERRED", "UNDER_REVIEW"] as const;

/**
 * Stage 3.8 Requirements Studio: navigator (capture/search/list) on the
 * left; workbench stacks hierarchy, the structured editor, and the
 * capture/generate panel. Wave A shell + Wave B creation flows.
 */
export function RequirementsWorkspace() {
  const ide = useIde();
  const projectId = ide.projectId;

  const [requirements, setRequirements] = useState<RequirementDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [lifecycleFilter, setLifecycleFilter] = useState<string>("");
  const [scopeFilter, setScopeFilter] = useState<string>("");
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");

  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newType, setNewType] = useState<RequirementType>("FUNCTIONAL");
  const [newPriority, setNewPriority] = useState<string>("SHOULD");

  // Latest-value refs + a sequence guard: a fetch that started before a
  // create/search change must never overwrite fresher list state.
  const searchRef = useRef(search);
  searchRef.current = search;
  const lifecycleRef = useRef(lifecycleFilter);
  lifecycleRef.current = lifecycleFilter;
  const scopeRef = useRef(scopeFilter);
  scopeRef.current = scopeFilter;
  const loadSeqRef = useRef(0);

  const load = useCallback(async () => {
    if (!projectId) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const rows = await listRequirements(projectId, {
        search: searchRef.current.trim() || undefined,
        lifecycle: (lifecycleRef.current || undefined) as RequirementLifecycle | undefined,
        scope: (scopeRef.current || undefined) as
          "IN_SCOPE" | "OUT_OF_SCOPE" | "CANDIDATE" | "DEFERRED" | "UNDER_REVIEW" | undefined,
      });
      if (seq === loadSeqRef.current) setRequirements(rows);
    } catch {
      if (seq === loadSeqRef.current) setError("Could not load requirements. Try again.");
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load, search, lifecycleFilter, scopeFilter]);

  const selected = useMemo(
    () => requirements.find((r) => r.id === selectedId) ?? null,
    [requirements, selectedId],
  );

  const hierarchyRefreshKey = useMemo(
    () => requirements.map((r) => `${r.id}:${r.version}:${r.parentId ?? ""}`).join("|"),
    [requirements],
  );

  const handleChanged = useCallback((dto: RequirementDto) => {
    setRequirements((prev) => prev.map((r) => (r.id === dto.id ? dto : r)));
  }, []);

  async function handleCreate() {
    if (!projectId) return;
    if (!newTitle.trim() || !newDescription.trim()) {
      setError("A title and description are required to create a requirement.");
      return;
    }
    setError(null);
    try {
      const created = await createRequirement(projectId, {
        title: newTitle.trim(),
        description: newDescription.trim(),
        reqType: newType,
        priority: (newPriority || undefined) as "MUST" | "SHOULD" | "COULD" | "WONT" | undefined,
      });
      setRequirements((prev) => [...prev.filter((r) => r.id !== created.id), created]);
      setSelectedId(created.id);
      setNewTitle("");
      setNewDescription("");
      // Reconcile with the server under the latest filters; the sequence
      // guard in load() discards any fetch started before this create.
      void load();
    } catch {
      setError("Could not create the requirement. Check the fields and try again.");
    }
  }

  if (!projectId) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-on-surface-variant">
        Open a project to use the Requirements Studio.
      </div>
    );
  }

  return (
    <div aria-label="Requirements workspace" className="flex h-full gap-4 p-4">
      <nav
        aria-label="Requirements navigator"
        className="flex w-80 shrink-0 flex-col gap-4 overflow-y-auto rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm"
      >
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">New requirement</h2>
          <label className="text-xs text-on-surface-variant" htmlFor="req-new-title">
            Requirement title
          </label>
          <input
            id="req-new-title"
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/40"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Patient can book appointments"
          />
          <label className="text-xs text-on-surface-variant" htmlFor="req-new-description">
            Requirement description
          </label>
          <textarea
            id="req-new-description"
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/40"
            rows={3}
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="The system lets patients book an available slot and shows a confirmation."
          />
          <label className="text-xs text-on-surface-variant" htmlFor="req-new-type">
            Requirement type
          </label>
          <select
            id="req-new-type"
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/40"
            value={newType}
            onChange={(e) => setNewType(e.target.value as RequirementType)}
          >
            {REQ_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <label className="text-xs text-on-surface-variant" htmlFor="req-new-priority">
            Requirement priority
          </label>
          <select
            id="req-new-priority"
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/40"
            value={newPriority}
            onChange={(e) => setNewPriority(e.target.value)}
          >
            {PRIORITIES.map((p) => (
              <option key={p || "none"} value={p}>
                {p || "None"}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90"
            onClick={() => void handleCreate()}
          >
            Create requirement
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-xs text-on-surface-variant" htmlFor="req-search">
            Search requirements
          </label>
          <input
            id="req-search"
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/40"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, description, REQ key…"
          />
          <label className="text-xs text-on-surface-variant" htmlFor="req-lifecycle-filter">
            Lifecycle filter
          </label>
          <select
            id="req-lifecycle-filter"
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/40"
            value={lifecycleFilter}
            onChange={(e) => setLifecycleFilter(e.target.value)}
          >
            <option value="">All lifecycles</option>
            {LIFECYCLES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <label className="text-xs text-on-surface-variant" htmlFor="req-scope-filter">
            Scope filter
          </label>
          <select
            id="req-scope-filter"
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/40"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
          >
            <option value="">All scopes</option>
            {SCOPES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-on-surface-variant">List density</span>
          <button
            type="button"
            aria-label="Toggle list density"
            aria-pressed={density === "compact"}
            onClick={() => setDensity((d) => (d === "compact" ? "comfortable" : "compact"))}
            className="rounded-lg border border-outline-variant px-2.5 py-1 text-xs text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
          >
            {density === "compact" ? "Compact" : "Comfortable"}
          </button>
        </div>

        {loading ? <p className="text-sm text-on-surface-variant">Loading requirements…</p> : null}
        {error ? (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        ) : null}

        <div aria-label="Requirement list" className="flex flex-col gap-1">
          {requirements.length === 0 && !loading ? (
            <p className="text-sm text-on-surface-variant">
              No requirements yet. Capture the first one above.
            </p>
          ) : null}
          {requirements.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedId(r.id)}
              className={`rounded-lg border border-outline-variant text-left text-on-surface hover:bg-surface-container ${
                density === "compact" ? "px-2 py-1 text-xs" : "px-2 py-1.5 text-sm"
              } ${
                r.id === selectedId
                  ? "border-primary bg-secondary-container text-on-secondary-container"
                  : ""
              }`}
            >
              <span className="font-medium">{r.key || "REQ-?"}</span> {r.title}
              <span className="block text-xs text-on-surface-variant">
                {r.lifecycle} · {r.reqType}
                {r.priority ? ` · ${r.priority}` : ""}
              </span>
            </button>
          ))}
        </div>
      </nav>

      <section
        aria-label="Requirements workbench"
        className="min-w-0 flex-1 overflow-y-auto rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm"
      >
        <div className="flex flex-col gap-4">
          <RequirementsSavedFiltersPanel
            projectId={projectId}
            filters={{ search, lifecycle: lifecycleFilter, scope: scopeFilter }}
            onApply={(f) => {
              setSearch(f.search);
              setLifecycleFilter(f.lifecycle);
              setScopeFilter(f.scope);
            }}
            refreshKey={hierarchyRefreshKey}
          />
          <RequirementsHierarchyPanel
            projectId={projectId}
            refreshKey={hierarchyRefreshKey}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
          <RequirementsEditorPanel
            requirement={selected}
            siblings={requirements}
            onChanged={handleChanged}
            onListChanged={() => void load()}
          />
          <RequirementsPrioritizationPanel requirement={selected} onChanged={handleChanged} />
          <RequirementsReviewPanel requirement={selected} onChanged={handleChanged} />
          <RequirementsHistoryPanel requirement={selected} onChanged={handleChanged} />
          <RequirementsImpactPanel requirement={selected} />
          <DecisionsLinkedPanel entityId={selected?.id ?? null} entityLabel="this requirement" />
          <RequirementsCommentsPanel requirement={selected} />
          <RequirementsBulkPanel
            projectId={projectId}
            siblings={requirements}
            onListChanged={() => void load()}
          />
          <RequirementsQualityPanel requirement={selected} />
          <RequirementsDependenciesPanel requirement={selected} siblings={requirements} />
          <RequirementsTraceabilityPanel
            projectId={projectId}
            requirement={selected}
            refreshKey={hierarchyRefreshKey}
          />
          <RequirementsDedupePanel projectId={projectId} refreshKey={hierarchyRefreshKey} />
          <RequirementsScopeWarningsPanel projectId={projectId} refreshKey={hierarchyRefreshKey} />
          <RequirementsBaselinePanel projectId={projectId} refreshKey={hierarchyRefreshKey} />
          <RequirementsExportPanel projectId={projectId} refreshKey={hierarchyRefreshKey} />
          <RequirementsBranchesPanel
            projectId={projectId}
            siblings={requirements}
            refreshKey={hierarchyRefreshKey}
            onListChanged={() => void load()}
          />
          <RequirementsAgentPanel
            projectId={projectId}
            siblings={requirements}
            onListChanged={() => void load()}
          />
          <RequirementsCapturePanel projectId={projectId} onCreated={() => void load()} />
        </div>
      </section>
    </div>
  );
}

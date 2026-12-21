"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  REQUIREMENT_LIFECYCLE_TRANSITIONS,
  type RequirementDto,
  type RequirementLifecycle,
  type RequirementType,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { createRequirement, listRequirements, updateRequirement } from "@/lib/api/requirements";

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
 * Stage 3.8 Requirements Studio (Wave A shell): navigator with capture +
 * search/list, workbench with the basic detail editor. The structured
 * editor, hierarchy tree and criteria UI land in Wave B (3.8.6–3.8.8).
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

  // Create form
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newType, setNewType] = useState<RequirementType>("FUNCTIONAL");
  const [newPriority, setNewPriority] = useState<string>("SHOULD");

  // Edit form (mirrors the selected requirement)
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editLifecycle, setEditLifecycle] = useState<RequirementLifecycle>("DRAFT");
  const [editPriority, setEditPriority] = useState<string>("");
  const [editScope, setEditScope] = useState<string>("CANDIDATE");
  const [editParentId, setEditParentId] = useState<string>("");

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await listRequirements(projectId, {
        search: search.trim() || undefined,
        lifecycle: (lifecycleFilter || undefined) as RequirementLifecycle | undefined,
      });
      setRequirements(rows);
    } catch {
      setError("Could not load requirements. Try again.");
    } finally {
      setLoading(false);
    }
  }, [projectId, search, lifecycleFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(
    () => requirements.find((r) => r.id === selectedId) ?? null,
    [requirements, selectedId],
  );

  useEffect(() => {
    if (!selected) return;
    setEditTitle(selected.title);
    setEditDescription(selected.description);
    setEditLifecycle(selected.lifecycle);
    setEditPriority(selected.priority ?? "");
    setEditScope(selected.scope);
    setEditParentId(selected.parentId ?? "");
  }, [selected]);

  async function handleCreate() {
    if (!projectId || !newTitle.trim() || !newDescription.trim()) return;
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
    } catch {
      setError("Could not create the requirement. Check the fields and try again.");
    }
  }

  async function handleSave() {
    if (!selected) return;
    setError(null);
    try {
      const updated = await updateRequirement(selected.id, {
        title: editTitle.trim() || undefined,
        description: editDescription.trim() || undefined,
        lifecycle: editLifecycle,
        priority: (editPriority || null) as "MUST" | "SHOULD" | "COULD" | "WONT" | null,
        scope: editScope as (typeof SCOPES)[number],
        parentId: editParentId || null,
        expectedVersion: selected.version,
      });
      setRequirements((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch {
      setError("Could not save. The requirement may have changed — reload and try again.");
    }
  }

  if (!projectId) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        Open a project to use the Requirements Studio.
      </div>
    );
  }

  return (
    <div aria-label="Requirements workspace" className="flex h-full">
      <nav
        aria-label="Requirements navigator"
        className="flex w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r p-4"
      >
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">New requirement</h2>
          <label className="text-xs text-muted-foreground" htmlFor="req-new-title">
            Requirement title
          </label>
          <input
            id="req-new-title"
            className="rounded border px-2 py-1 text-sm"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Patient can book appointments"
          />
          <label className="text-xs text-muted-foreground" htmlFor="req-new-description">
            Requirement description
          </label>
          <textarea
            id="req-new-description"
            className="rounded border px-2 py-1 text-sm"
            rows={3}
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="The system lets patients book an available slot and shows a confirmation."
          />
          <label className="text-xs text-muted-foreground" htmlFor="req-new-type">
            Requirement type
          </label>
          <select
            id="req-new-type"
            className="rounded border px-2 py-1 text-sm"
            value={newType}
            onChange={(e) => setNewType(e.target.value as RequirementType)}
          >
            {REQ_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <label className="text-xs text-muted-foreground" htmlFor="req-new-priority">
            Requirement priority
          </label>
          <select
            id="req-new-priority"
            className="rounded border px-2 py-1 text-sm"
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
            className="rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
            onClick={() => void handleCreate()}
          >
            Create requirement
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-xs text-muted-foreground" htmlFor="req-search">
            Search requirements
          </label>
          <input
            id="req-search"
            className="rounded border px-2 py-1 text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, description, REQ key…"
          />
          <label className="text-xs text-muted-foreground" htmlFor="req-lifecycle-filter">
            Lifecycle filter
          </label>
          <select
            id="req-lifecycle-filter"
            className="rounded border px-2 py-1 text-sm"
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
        </div>

        {loading ? <p className="text-sm text-muted-foreground">Loading requirements…</p> : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <div aria-label="Requirement list" className="flex flex-col gap-1">
          {requirements.length === 0 && !loading ? (
            <p className="text-sm text-muted-foreground">
              No requirements yet. Capture the first one above.
            </p>
          ) : null}
          {requirements.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedId(r.id)}
              className={`rounded border px-2 py-1.5 text-left text-sm ${
                r.id === selectedId ? "border-primary bg-accent" : ""
              }`}
            >
              <span className="font-medium">{r.key || "REQ-?"}</span> {r.title}
              <span className="block text-xs text-muted-foreground">
                {r.lifecycle} · {r.reqType}
                {r.priority ? ` · ${r.priority}` : ""}
              </span>
            </button>
          ))}
        </div>
      </nav>

      <section aria-label="Requirements workbench" className="flex-1 overflow-y-auto p-4">
        {!selected ? (
          <p className="text-sm text-muted-foreground">
            Select a requirement to inspect it, or capture a new one.
          </p>
        ) : (
          <div aria-label="Requirement detail" className="flex max-w-2xl flex-col gap-3">
            <div className="flex items-baseline gap-2">
              <h2 className="text-base font-semibold">{selected.key || "REQ-?"}</h2>
              <span className="text-xs text-muted-foreground">
                {selected.lifecycle} · version {selected.version}
              </span>
            </div>
            <label className="text-xs text-muted-foreground" htmlFor="req-edit-title">
              Title
            </label>
            <input
              id="req-edit-title"
              className="rounded border px-2 py-1 text-sm"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
            <label className="text-xs text-muted-foreground" htmlFor="req-edit-description">
              Description
            </label>
            <textarea
              id="req-edit-description"
              className="rounded border px-2 py-1 text-sm"
              rows={4}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
            <label className="text-xs text-muted-foreground" htmlFor="req-edit-lifecycle">
              Lifecycle
            </label>
            <select
              id="req-edit-lifecycle"
              className="rounded border px-2 py-1 text-sm"
              value={editLifecycle}
              onChange={(e) => setEditLifecycle(e.target.value as RequirementLifecycle)}
            >
              {LIFECYCLES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <label className="text-xs text-muted-foreground" htmlFor="req-edit-priority">
              Priority
            </label>
            <select
              id="req-edit-priority"
              className="rounded border px-2 py-1 text-sm"
              value={editPriority}
              onChange={(e) => setEditPriority(e.target.value)}
            >
              {PRIORITIES.map((p) => (
                <option key={p || "none"} value={p}>
                  {p || "None"}
                </option>
              ))}
            </select>
            <label className="text-xs text-muted-foreground" htmlFor="req-edit-scope">
              Scope
            </label>
            <select
              id="req-edit-scope"
              className="rounded border px-2 py-1 text-sm"
              value={editScope}
              onChange={(e) => setEditScope(e.target.value)}
            >
              {SCOPES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <label className="text-xs text-muted-foreground" htmlFor="req-edit-parent">
              Parent requirement
            </label>
            <select
              id="req-edit-parent"
              className="rounded border px-2 py-1 text-sm"
              value={editParentId}
              onChange={(e) => setEditParentId(e.target.value)}
            >
              <option value="">(none)</option>
              {requirements
                .filter((r) => r.id !== selected.id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.key} {r.title}
                  </option>
                ))}
            </select>
            <p className="text-xs text-muted-foreground">
              {selected.acceptanceCriteria.length} acceptance criteria · origin {selected.origin} ·
              updated {selected.updatedAt.slice(0, 10)}
            </p>
            <button
              type="button"
              className="self-start rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
              onClick={() => void handleSave()}
            >
              Save requirement
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  RequirementBranchCompare,
  RequirementBranchDetail,
  RequirementBranchSummary,
  RequirementDto,
} from "@onesource/shared";
import {
  addBranchItem,
  compareBranch,
  createBranch,
  getBranch,
  listBranches,
  mergeBranch,
  removeBranchItem,
} from "@/lib/api/requirements";

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-on-surface-variant";
const btnCls = "rounded border px-2.5 py-1 text-xs";
const SCOPES = ["", "IN_SCOPE", "OUT_OF_SCOPE", "CANDIDATE", "DEFERRED", "UNDER_REVIEW"] as const;
const PRIORITIES = ["", "MUST", "SHOULD", "COULD", "WONT"] as const;

interface Props {
  projectId: string;
  siblings: RequirementDto[];
  refreshKey: string;
  onListChanged: () => void;
}

/**
 * Stage 3.8.20 requirement branches: named alternative scope sets over the
 * canonical requirements. Items carry optional scope/priority overrides;
 * compare shows drift vs canonical; merge applies selected overrides
 * through the versioned update path (each becomes a revision).
 */
export function RequirementsBranchesPanel({
  projectId,
  siblings,
  refreshKey,
  onListChanged,
}: Props) {
  const [name, setName] = useState("");
  const [branches, setBranches] = useState<RequirementBranchSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RequirementBranchDetail | null>(null);
  const [addReqId, setAddReqId] = useState("");
  const [addScope, setAddScope] = useState("");
  const [addPriority, setAddPriority] = useState("");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [compare, setCompare] = useState<RequirementBranchCompare | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    try {
      setBranches(await listBranches(projectId));
    } catch {
      setError("Could not load branches. Try again.");
    }
  }, [projectId]);

  const loadDetail = useCallback(async (id: string) => {
    try {
      setDetail(await getBranch(id));
    } catch {
      setError("Could not load the branch. Try again.");
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList, refreshKey]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  async function create() {
    if (!name.trim()) {
      setError("Branch name is required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createBranch(projectId, { name: name.trim() });
      setName("");
      setSelectedId(created.id);
      await loadList();
    } catch {
      setError("Could not create the branch — try again.");
    } finally {
      setBusy(false);
    }
  }

  async function addItem() {
    if (!selectedId || !addReqId) {
      setError("Pick a requirement to add to the branch.");
      return;
    }
    setBusy(true);
    setError(null);
    setCompare(null);
    try {
      await addBranchItem(selectedId, {
        requirementId: addReqId,
        scopeOverride: (addScope || null) as never,
        priorityOverride: (addPriority || null) as never,
      });
      setAddReqId("");
      setAddScope("");
      setAddPriority("");
      await loadDetail(selectedId);
      await loadList();
    } catch {
      setError("Could not add the item — it may already be in the branch.");
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(itemId: string) {
    if (!selectedId) return;
    setError(null);
    try {
      await removeBranchItem(selectedId, itemId);
      await loadDetail(selectedId);
      await loadList();
    } catch {
      setError("Could not remove the item — try again.");
    }
  }

  async function runCompare() {
    if (!selectedId) return;
    setError(null);
    try {
      setCompare(await compareBranch(selectedId));
    } catch {
      setError("Could not compare the branch — try again.");
    }
  }

  async function runMerge() {
    if (!selectedId || checked.size === 0) {
      setError("Select at least one item to merge.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await mergeBranch(selectedId, { itemIds: [...checked] });
      setMessage(
        `Merged ${res.updated.length} item(s) into canonical requirements; skipped ${res.skipped.length}. Branch marked MERGED.`,
      );
      setChecked(new Set());
      setCompare(null);
      await loadDetail(selectedId);
      await loadList();
      onListChanged();
    } catch {
      setError("Merge failed — try again.");
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div aria-label="Requirement branches" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Requirement branches</h3>
      <p className="text-xs text-on-surface-variant">
        Named alternative scope sets over the canonical requirements (e.g. mvp-minimal vs
        mvp-enterprise). Overrides apply only when you merge selected items.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      {message ? <p className="text-sm">{message}</p> : null}
      <label className={labelCls} htmlFor="req-branch-name">
        Branch name
      </label>
      <input
        id="req-branch-name"
        className={inputCls}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="mvp-minimal"
      />
      <button
        type="button"
        className="self-start rounded bg-primary px-3 py-1.5 text-sm font-medium text-on-primary"
        disabled={busy}
        onClick={() => void create()}
      >
        {busy ? "Creating…" : "Create branch"}
      </button>
      {branches.length > 0 ? (
        <div className="flex flex-wrap gap-2" aria-label="Branch list">
          {branches.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`rounded border px-2 py-1 text-sm ${b.id === selectedId ? "bg-secondary-container font-medium text-on-secondary-container" : ""}`}
              aria-label={`Branch ${b.name}`}
              onClick={() => {
                setSelectedId(b.id);
                setCompare(null);
                setChecked(new Set());
              }}
            >
              {b.name} · {b.itemCount} items · {b.status}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-xs text-on-surface-variant">No branches yet.</p>
      )}
      {detail ? (
        <div aria-label="Branch detail" className="flex flex-col gap-2">
          <p className="text-sm font-medium">
            {detail.name} ({detail.status}) — {detail.items.length} item(s)
          </p>
          {detail.items.length === 0 ? (
            <p className="text-xs text-on-surface-variant">
              No items yet — add requirements below.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {detail.items.map((i) => (
                <li key={i.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    aria-label={`Merge item ${i.reqKey}`}
                    checked={checked.has(i.id)}
                    onChange={() => toggle(i.id)}
                  />
                  <span className="flex-1">
                    <span className="font-medium">{i.reqKey}</span> {i.title}{" "}
                    <span className="text-xs text-on-surface-variant">
                      {i.hasOverride
                        ? `override: ${i.scopeOverride ?? "scope keep"} / ${i.priorityOverride ?? "priority keep"}`
                        : `canonical: ${i.canonicalScope ?? "?"} / ${i.canonicalPriority ?? "none"}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    className={btnCls}
                    aria-label={`Remove ${i.reqKey} from branch`}
                    onClick={() => void removeItem(i.id)}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label className={labelCls} htmlFor="req-branch-add-req">
                Requirement
              </label>
              <select
                id="req-branch-add-req"
                className={inputCls}
                value={addReqId}
                onChange={(e) => setAddReqId(e.target.value)}
              >
                <option value="">Select requirement…</option>
                {siblings.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.key} {r.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className={labelCls} htmlFor="req-branch-add-scope">
                Scope override
              </label>
              <select
                id="req-branch-add-scope"
                className={inputCls}
                value={addScope}
                onChange={(e) => setAddScope(e.target.value)}
              >
                {SCOPES.map((s) => (
                  <option key={s || "keep"} value={s}>
                    {s || "(keep)"}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className={labelCls} htmlFor="req-branch-add-priority">
                Priority override
              </label>
              <select
                id="req-branch-add-priority"
                className={inputCls}
                value={addPriority}
                onChange={(e) => setAddPriority(e.target.value)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p || "keep"} value={p}>
                    {p || "(keep)"}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" className={btnCls} disabled={busy} onClick={() => void addItem()}>
              Add to branch
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnCls} onClick={() => void runCompare()}>
              Compare with canonical
            </button>
            <button
              type="button"
              className="rounded bg-primary px-2.5 py-1 text-xs font-medium text-on-primary"
              disabled={busy || checked.size === 0}
              onClick={() => void runMerge()}
            >
              Merge selected items
            </button>
          </div>
          {compare ? (
            <div aria-label="Branch comparison" className="flex flex-col gap-1 text-sm">
              <p>
                Differing from {compare.againstName}: {compare.differing.length} · Only in branch:{" "}
                {compare.onlyInBranch.length}
              </p>
              {compare.differing.map((d) => (
                <p key={d.key} className="text-xs">
                  {d.key} {d.title}: branch {d.branchScope ?? "—"}/{d.branchPriority ?? "—"} vs{" "}
                  {compare.againstName} {d.againstScope ?? "—"}/{d.againstPriority ?? "—"}
                </p>
              ))}
              {compare.onlyInBranch.map((o) => (
                <p key={o.key} className="text-xs">
                  only in branch: {o.key} {o.title}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

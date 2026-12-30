"use client";

import { useEffect, useState, type JSX } from "react";
import type { Concept, ConceptVariant, Idea, IdeaBranch } from "@onesource/shared";
import {
  createBranch,
  createVariant,
  listBranches,
  listVariants,
  promoteVariant,
  updateBranch,
} from "@/lib/api/ideation";

const inputCls = "rounded border px-2 py-1 text-sm";
const inputStyle = { borderColor: "var(--border)" };

/**
 * Stage 3.7.8: branches + variants panel. Branches are named exploration
 * lines under the idea; variants are alternate positionings of a concept,
 * promotable into real concepts (copy-forward, parent untouched).
 */
export function IdeationBranchPanel({
  idea,
  concepts,
  onChanged,
}: {
  idea: Idea;
  concepts: Concept[];
  onChanged: () => void;
}): JSX.Element {
  const [branches, setBranches] = useState<IdeaBranch[]>([]);
  const [branchTitle, setBranchTitle] = useState("");
  const [branchSummary, setBranchSummary] = useState("");
  const [variantConceptId, setVariantConceptId] = useState("");
  const [variantTitle, setVariantTitle] = useState("");
  const [variantPositioning, setVariantPositioning] = useState("");
  const [variantDescription, setVariantDescription] = useState("");
  const [variantsByConcept, setVariantsByConcept] = useState<Record<string, ConceptVariant[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refreshBranches(): Promise<void> {
    try {
      setBranches(await listBranches(idea.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load branches");
    }
  }

  useEffect(() => {
    void refreshBranches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idea.id]);

  async function refreshVariants(conceptId: string): Promise<void> {
    try {
      const rows = await listVariants(conceptId);
      setVariantsByConcept((prev) => ({ ...prev, [conceptId]: rows }));
    } catch {
      // Variant list is auxiliary; failures surface on next explicit action.
    }
  }

  async function run(fn: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function onCreateBranch(): Promise<void> {
    await run(async () => {
      await createBranch(idea.id, { title: branchTitle.trim(), summary: branchSummary.trim() });
      setBranchTitle("");
      setBranchSummary("");
      await refreshBranches();
    });
  }

  async function onArchiveBranch(branch: IdeaBranch): Promise<void> {
    await run(async () => {
      await updateBranch(branch.id, { status: "ARCHIVED" });
      await refreshBranches();
    });
  }

  async function onCreateVariant(): Promise<void> {
    const conceptId = variantConceptId || concepts[0]?.id || "";
    if (!conceptId) return;
    await run(async () => {
      await createVariant(conceptId, {
        title: variantTitle.trim(),
        positioning: variantPositioning.trim(),
        description: variantDescription.trim(),
      });
      setVariantTitle("");
      setVariantPositioning("");
      setVariantDescription("");
      await refreshVariants(conceptId);
    });
  }

  async function onPromote(variant: ConceptVariant): Promise<void> {
    await run(async () => {
      await promoteVariant(variant.id);
      await refreshVariants(variant.conceptId);
      onChanged();
    });
  }

  return (
    <div aria-label="Branches and variants" className="flex flex-col gap-3">
      <p className="font-medium">Branches &amp; variants</p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div aria-label="Branch list">
        {branches.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            No branches yet. A branch is a named line of exploration (e.g. a different audience).
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {branches.map((b) => (
              <li
                key={b.id}
                className="flex items-center justify-between gap-2 rounded border px-2 py-1"
                style={inputStyle}
              >
                <span>
                  <span className="font-medium">{b.title}</span>{" "}
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    {b.status}
                    {b.summary ? ` — ${b.summary}` : ""}
                  </span>
                </span>
                {b.status === "ACTIVE" ? (
                  <button
                    type="button"
                    aria-label={`Archive branch ${b.title}`}
                    disabled={busy}
                    onClick={() => void onArchiveBranch(b)}
                    className="rounded border px-2 py-0.5 text-xs"
                    style={inputStyle}
                  >
                    Archive
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div aria-label="New branch form" className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs">
          Branch title
          <input
            aria-label="Branch title"
            className={inputCls}
            style={inputStyle}
            value={branchTitle}
            onChange={(e) => setBranchTitle(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Branch summary
          <input
            aria-label="Branch summary"
            className={inputCls}
            style={inputStyle}
            value={branchSummary}
            onChange={(e) => setBranchSummary(e.target.value)}
          />
        </label>
        <button
          type="button"
          aria-label="Create branch"
          disabled={busy || !branchTitle.trim()}
          onClick={() => void onCreateBranch()}
          className="rounded bg-primary px-3 py-1.5 font-medium text-on-primary disabled:opacity-50"
        >
          Create branch
        </button>
      </div>

      <div aria-label="Variants by concept" className="flex flex-col gap-2">
        {concepts.map((concept) => {
          const variants = variantsByConcept[concept.id] ?? [];
          return (
            <div key={concept.id} className="rounded border p-2" style={inputStyle}>
              <p className="text-sm">
                <span className="font-medium">{concept.title}</span>{" "}
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  {variants.length} variant(s)
                </span>
              </p>
              <ul className="flex flex-col gap-1">
                {variants.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {v.title}{" "}
                      <span className="text-xs" style={{ color: "var(--muted)" }}>
                        {v.status}
                      </span>
                    </span>
                    {v.status === "DRAFT" ? (
                      <button
                        type="button"
                        aria-label={`Promote variant ${v.title}`}
                        disabled={busy}
                        onClick={() => void onPromote(v)}
                        className="rounded border px-2 py-0.5 text-xs"
                        style={inputStyle}
                      >
                        Promote
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                aria-label={`Load variants for ${concept.title}`}
                onClick={() => void refreshVariants(concept.id)}
                className="mt-1 rounded border px-2 py-0.5 text-xs"
                style={inputStyle}
              >
                Load variants
              </button>
            </div>
          );
        })}
      </div>

      <div aria-label="New variant form" className="flex flex-col gap-2">
        <label className="flex flex-col gap-1 text-xs">
          Concept for variant
          <select
            aria-label="Variant concept"
            className={inputCls}
            style={inputStyle}
            value={variantConceptId || concepts[0]?.id || ""}
            onChange={(e) => setVariantConceptId(e.target.value)}
          >
            {concepts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Variant title
          <input
            aria-label="Variant title"
            className={inputCls}
            style={inputStyle}
            value={variantTitle}
            onChange={(e) => setVariantTitle(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Variant positioning
          <input
            aria-label="Variant positioning"
            className={inputCls}
            style={inputStyle}
            value={variantPositioning}
            onChange={(e) => setVariantPositioning(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Variant description
          <textarea
            aria-label="Variant description"
            className={`${inputCls} min-h-14`}
            style={inputStyle}
            value={variantDescription}
            onChange={(e) => setVariantDescription(e.target.value)}
          />
        </label>
        <button
          type="button"
          aria-label="Create variant"
          disabled={
            busy || concepts.length === 0 || !variantTitle.trim() || !variantDescription.trim()
          }
          onClick={() => void onCreateVariant()}
          className="self-start rounded bg-primary px-3 py-1.5 font-medium text-on-primary disabled:opacity-50"
        >
          Create variant
        </button>
      </div>
    </div>
  );
}

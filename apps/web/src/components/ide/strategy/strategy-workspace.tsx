"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DecisionDto, DocumentSummaryDto, ProductEntityDto } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { useDocuments } from "@/features/ide/hooks/use-ide-documents";
import { createDocument } from "@/lib/api/documents";
import { listDecisions } from "@/lib/api/decisions";
import { DocumentEditor } from "../document/document-editor";

type NavigatorFilter = "all" | "document" | "goal";
type Selection = { kind: "document" | "goal"; id: string } | null;

const cardClass =
  "rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm";
const inputClass =
  "w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/40";
const primaryBtnClass =
  "rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-40";

function goalOutcome(entity: ProductEntityDto): string {
  const payload = entity.payload as Record<string, unknown> | null | undefined;
  const outcome = payload?.outcome;
  return typeof outcome === "string" && outcome.trim() ? outcome : entity.title;
}

/**
 * Strategy studio (built on existing data paths only): PRODUCT_STRATEGY
 * documents are the narrative, GOAL Product Brain entities are the OKR
 * goals, and the decision log reads the existing decisions API. Selecting
 * a strategy document embeds the real DocumentEditor by artifactId.
 */
export function StrategyWorkspace() {
  const ide = useIde();
  const projectId = ide.projectId ?? "";
  const { documents, load: reloadDocuments } = useDocuments(projectId);
  const { entities, createEntity } = useBrain(projectId);

  const [filter, setFilter] = useState<NavigatorFilter>("all");
  const [newTitle, setNewTitle] = useState("");
  const [entityType, setEntityType] = useState<"Document" | "Goal">("Document");
  const [goalTitle, setGoalTitle] = useState("");
  const [selection, setSelection] = useState<Selection>(null);
  const [decisions, setDecisions] = useState<DecisionDto[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const strategyDocs = useMemo(
    () => documents.filter((d: DocumentSummaryDto) => d.documentType === "PRODUCT_STRATEGY"),
    [documents],
  );
  const goals = useMemo(
    () => entities.filter((e: ProductEntityDto) => e.type === "GOAL" && !e.archivedAt),
    [entities],
  );

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    listDecisions(projectId, {})
      .then((rows) => {
        if (!cancelled) setDecisions(rows.slice(0, 10));
      })
      .catch(() => {
        if (!cancelled) setDecisions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const selectedDoc =
    selection?.kind === "document"
      ? (strategyDocs.find((d) => d.id === selection.id) ?? null)
      : null;
  const selectedGoal =
    selection?.kind === "goal" ? (goals.find((g) => g.id === selection.id) ?? null) : null;

  async function handleCreate() {
    const title = newTitle.trim();
    if (!projectId || !title || creating) return;
    setCreating(true);
    setError(null);
    try {
      if (entityType === "Document") {
        const created = await createDocument(projectId, {
          title,
          documentType: "PRODUCT_STRATEGY",
        });
        await reloadDocuments();
        setSelection({ kind: "document", id: created.id });
      } else {
        const ok = await createEntity("GOAL", title, title);
        if (!ok) throw new Error("create failed");
        setFilter("goal");
      }
      setNewTitle("");
    } catch {
      setError("Could not create the strategy item. Try again.");
    } finally {
      setCreating(false);
    }
  }

  async function handleAddGoal() {
    const title = goalTitle.trim();
    if (!projectId || !title) return;
    setError(null);
    const ok = await createEntity("GOAL", title, title);
    if (ok) setGoalTitle("");
    else setError("Could not add the goal. Try again.");
  }

  if (!ide.projectId) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-on-surface-variant">
        Open a project to use the Strategy studio.
      </div>
    );
  }

  const filterTabs: { value: NavigatorFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "document", label: "Documents" },
    { value: "goal", label: "Goals" },
  ];

  return (
    <div aria-label="Strategy workspace" className="flex flex-col gap-4">
      <section aria-label="Strategy summary" className={cardClass}>
        <h3 className="text-base font-semibold text-on-surface">Strategy summary</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="rounded-lg bg-secondary-container px-3 py-1.5 text-sm text-on-secondary-container">
            {strategyDocs.length} strategy {strategyDocs.length === 1 ? "document" : "documents"}
          </span>
          <span className="rounded-lg bg-secondary-container px-3 py-1.5 text-sm text-on-secondary-container">
            {goals.length} linked {goals.length === 1 ? "goal" : "goals"}
          </span>
          <span className="rounded-lg bg-secondary-container px-3 py-1.5 text-sm text-on-secondary-container">
            {decisions.length} recent {decisions.length === 1 ? "decision" : "decisions"}
          </span>
        </div>
      </section>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <nav aria-label="Strategy navigator" className={`${cardClass} w-full shrink-0 lg:w-80`}>
          <div role="tablist" aria-label="Filter strategy items" className="flex gap-1">
            {filterTabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={filter === tab.value}
                onClick={() => setFilter(tab.value)}
                className={`rounded-lg px-2.5 py-1 text-sm ${
                  filter === tab.value
                    ? "bg-secondary-container font-semibold text-on-secondary-container"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mt-4 flex flex-col gap-2">
            <label className="text-xs text-on-surface-variant" htmlFor="strategy-new-title">
              New strategy title
            </label>
            <input
              id="strategy-new-title"
              ref={titleInputRef}
              className={inputClass}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="North-star strategy"
            />
            <label className="text-xs text-on-surface-variant" htmlFor="strategy-entity-type">
              Entity type
            </label>
            <select
              id="strategy-entity-type"
              className={inputClass}
              value={entityType}
              onChange={(e) => setEntityType(e.target.value as "Document" | "Goal")}
            >
              <option value="Document">Document</option>
              <option value="Goal">Goal</option>
            </select>
            <button
              type="button"
              className={primaryBtnClass}
              disabled={creating || !newTitle.trim()}
              onClick={() => void handleCreate()}
            >
              {creating ? "Creating…" : "Create"}
            </button>
          </div>

          {error ? (
            <p role="alert" className="mt-3 text-sm text-error">
              {error}
            </p>
          ) : null}

          <div aria-label="Strategy items" className="mt-4 flex flex-col gap-1">
            {filter !== "goal" &&
              strategyDocs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setSelection({ kind: "document", id: doc.id })}
                  aria-pressed={selection?.kind === "document" && selection.id === doc.id}
                  className={`rounded-lg border px-2 py-1.5 text-left text-sm ${
                    selection?.kind === "document" && selection.id === doc.id
                      ? "border-primary bg-secondary-container text-on-secondary-container"
                      : "border-outline-variant text-on-surface hover:bg-surface-container"
                  }`}
                >
                  <span className="font-medium">{doc.title}</span>
                  <span className="block text-xs text-on-surface-variant">
                    Strategy document · {doc.status}
                  </span>
                </button>
              ))}
            {filter !== "document" &&
              goals.map((goal) => (
                <button
                  key={goal.id}
                  type="button"
                  onClick={() => setSelection({ kind: "goal", id: goal.id })}
                  aria-pressed={selection?.kind === "goal" && selection.id === goal.id}
                  className={`rounded-lg border px-2 py-1.5 text-left text-sm ${
                    selection?.kind === "goal" && selection.id === goal.id
                      ? "border-primary bg-secondary-container text-on-secondary-container"
                      : "border-outline-variant text-on-surface hover:bg-surface-container"
                  }`}
                >
                  <span className="font-medium">{goal.title}</span>
                  <span className="block text-xs text-on-surface-variant">OKR goal</span>
                </button>
              ))}
            {strategyDocs.length === 0 && goals.length === 0 ? (
              <p className="text-sm text-on-surface-variant">
                No strategy items yet. Create the first one above.
              </p>
            ) : null}
          </div>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <section aria-label="Strategy narrative document" className={cardClass}>
            <h3 className="text-base font-semibold text-on-surface">Strategy narrative document</h3>
            {selectedDoc ? (
              <div className="mt-3 flex h-[620px] flex-col">
                <DocumentEditor key={selectedDoc.artifactId} artifactId={selectedDoc.artifactId} />
              </div>
            ) : selectedGoal ? (
              <div className="mt-3">
                <p className="font-medium text-on-surface">{selectedGoal.title}</p>
                <p className="mt-1 text-sm text-on-surface-variant">{goalOutcome(selectedGoal)}</p>
                <p className="mt-2 text-sm text-on-surface-variant">
                  Select a strategy document in the navigator to edit the narrative.
                </p>
              </div>
            ) : (
              <div className="mt-3 flex flex-col items-start gap-2">
                <p className="text-sm text-on-surface-variant">
                  No strategy document selected. Create one from the navigator to start the
                  narrative.
                </p>
                <button
                  type="button"
                  className="rounded-lg border border-outline-variant px-3 py-1.5 text-sm text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                  onClick={() => titleInputRef.current?.focus()}
                >
                  Create your first strategy
                </button>
              </div>
            )}
          </section>

          <section aria-label="Linked OKR goals" className={cardClass}>
            <h3 className="text-base font-semibold text-on-surface">Linked OKR goals</h3>
            {goals.length === 0 ? (
              <p className="mt-2 text-sm text-on-surface-variant">
                No goals yet. Add the first objective below.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {goals.map((goal) => (
                  <li key={goal.id}>
                    <button
                      type="button"
                      onClick={() => setSelection({ kind: "goal", id: goal.id })}
                      className="w-full rounded-lg border border-outline-variant px-2 py-1.5 text-left text-sm text-on-surface hover:bg-surface-container"
                    >
                      <span className="font-medium">{goal.title}</span>
                      <span className="block text-xs text-on-surface-variant">
                        {goalOutcome(goal)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex gap-2">
              <input
                aria-label="New goal title"
                className={inputClass}
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder="Grow weekly active teams"
              />
              <button
                type="button"
                className={`${primaryBtnClass} shrink-0`}
                disabled={!goalTitle.trim()}
                onClick={() => void handleAddGoal()}
              >
                Add goal
              </button>
            </div>
          </section>

          <section aria-label="Decision log and evidence" className={cardClass}>
            <h3 className="text-base font-semibold text-on-surface">Decision log and evidence</h3>
            {decisions.length === 0 ? (
              <p className="mt-2 text-sm text-on-surface-variant">
                No decisions recorded yet. Decisions you approve will appear here.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {decisions.map((decision) => (
                  <li key={decision.id}>
                    <button
                      type="button"
                      onClick={() => ide.openSection("section:Decisions")}
                      className="w-full rounded-lg border border-outline-variant px-2 py-1.5 text-left text-sm text-on-surface hover:bg-surface-container"
                    >
                      <span className="font-medium">
                        {decision.decisionKey ? `${decision.decisionKey} · ` : ""}
                        {decision.title}
                      </span>
                      <span className="block text-xs text-on-surface-variant">
                        {decision.status}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

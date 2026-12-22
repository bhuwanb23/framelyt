"use client";

import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import {
  TASK_STATUS_VALUES,
  TASK_TEMPLATES,
  type TaskDto,
  type TaskStatus,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { useBrain } from "@/features/ide/hooks/use-ide-brain";
import { cn } from "@/lib/utils";
import {
  archiveTask,
  createTask,
  createTaskFromArtifact,
  listTasks,
  transitionTask,
} from "@/lib/api/tasks";

/**
 * Stage 3.10.3: Execution Studio.
 * Left Execution Explorer groups (Epics, Backlog, Active, Done, Archived),
 * center Workbench with task list + kanban-lite board, inline quick-create.
 * Full editor lands in 3.10.8; status moves here use the lifecycle endpoint.
 */

const BOARD_COLUMNS: TaskStatus[] = ["BACKLOG", "READY", "IN_PROGRESS", "IN_REVIEW", "DONE"];

function groupOf(task: TaskDto): string {
  if (task.archivedAt) return "Archived";
  if (task.kind === "EPIC") return "Epics";
  if (task.status === "BACKLOG") return "Backlog";
  if (task.status === "DONE" || task.status === "CANCELLED") return "Done";
  return "Active";
}

export function ExecutionStudio(): JSX.Element {
  const ide = useIde();
  const projectId = ide.projectId;
  const { entities } = useBrain(projectId);
  const requirements = entities.filter((e) => e.type === "REQUIREMENT");
  const [templateId, setTemplateId] = useState("");
  const [captureReqId, setCaptureReqId] = useState("");
  const [tasks, setTasks] = useState<TaskDto[]>([]);
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "board">("list");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const [active, archived] = await Promise.all([
        listTasks(projectId, { archived: "false" }),
        listTasks(projectId, { archived: "true" }),
      ]);
      setTasks([...active, ...archived]);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tasks");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const groups = useMemo(() => {
    const map = new Map<string, TaskDto[]>();
    for (const g of ["Epics", "Backlog", "Active", "Done", "Archived"]) map.set(g, []);
    for (const t of tasks) map.get(groupOf(t))?.push(t);
    return map;
  }, [tasks]);

  const selected = tasks.find((t) => t.id === selectedId) ?? null;

  async function handleCreate(): Promise<void> {
    const text = title.trim();
    if (!text || !projectId || creating) return;
    setCreating(true);
    try {
      const created = await createTask(projectId, {
        title: text,
        kind: "TASK",
        type: "FEATURE_IMPLEMENTATION",
        priority: "MEDIUM",
        template: templateId || undefined,
      });
      setTasks((prev) => [...prev, created]);
      setTitle("");
      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create task");
    } finally {
      setCreating(false);
    }
  }

  async function handleTransition(task: TaskDto, toStatus: TaskStatus): Promise<void> {
    try {
      const updated = await transitionTask(task.id, { toStatus, version: task.version });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transition failed");
    }
  }

  async function handleArchive(task: TaskDto): Promise<void> {
    try {
      const updated = await archiveTask(task.id);
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Archive failed");
    }
  }

  function renderCard(task: TaskDto): JSX.Element {
    return (
      <button
        key={task.id}
        type="button"
        data-testid={`task-card-${task.key}`}
        onClick={() => setSelectedId(task.id)}
        className={cn(
          "block w-full rounded border px-2 py-1.5 text-left text-sm",
          task.id === selectedId
            ? "border-neutral-500 bg-neutral-100 dark:bg-neutral-800"
            : "border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900",
        )}
      >
        <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
          {task.key}
        </span>{" "}
        {task.title}
        {task.verified ? (
          <span className="ml-2 rounded bg-emerald-100 px-1 text-xs text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
            verified
          </span>
        ) : null}
      </button>
    );
  }

  return (
    <div data-testid="execution-studio" className="flex min-h-0 flex-1 text-sm">
      {/* Execution Explorer */}
      <div className="w-56 shrink-0 overflow-y-auto border-r p-3" aria-label="Execution Explorer">
        <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
          EXECUTION EXPLORER
        </p>
        {["Epics", "Backlog", "Active", "Done", "Archived"].map((name) => (
          <div key={name} className="mt-3" data-testid={`explorer-group-${name.toLowerCase()}`}>
            <p className="font-medium">
              {name}{" "}
              <span style={{ color: "var(--muted)" }}>({groups.get(name)?.length ?? 0})</span>
            </p>
            <div className="mt-1 flex flex-col gap-1">
              {(groups.get(name) ?? []).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className="truncate rounded px-1 py-0.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                    {t.key}
                  </span>{" "}
                  {t.title}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Workbench */}
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold">Execution Studio</h2>
          <div className="ml-auto flex gap-1">
            <button
              type="button"
              data-testid="view-list"
              onClick={() => setView("list")}
              className={cn("rounded border px-2 py-1", view === "list" && "font-semibold")}
            >
              List
            </button>
            <button
              type="button"
              data-testid="view-board"
              onClick={() => setView("board")}
              className={cn("rounded border px-2 py-1", view === "board" && "font-semibold")}
            >
              Board
            </button>
          </div>
        </div>

        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreate();
          }}
        >
          <input
            data-testid="task-create-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="New task title…"
            aria-label="New task title"
            className="flex-1 rounded border px-2 py-1.5"
          />
          <select
            data-testid="task-template-select"
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            aria-label="Task template"
            className="rounded border px-2 py-1.5"
          >
            <option value="">No template</option>
            {TASK_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            data-testid="task-create-button"
            disabled={creating || !title.trim()}
            className="rounded border px-3 py-1.5 font-medium disabled:opacity-50"
          >
            Create task
          </button>
        </form>

        {/* 3.10.4: capture a task from an approved requirement. */}
        <div className="mt-2 flex gap-2">
          <select
            data-testid="capture-requirement-select"
            value={captureReqId}
            onChange={(e) => setCaptureReqId(e.target.value)}
            aria-label="Requirement to capture from"
            className="flex-1 rounded border px-2 py-1.5"
          >
            <option value="">Capture from requirement…</option>
            {requirements.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="capture-from-requirement-button"
            disabled={!captureReqId || !projectId}
            onClick={() => {
              void (async () => {
                try {
                  const created = await createTaskFromArtifact(projectId, {
                    sourceKind: "REQUIREMENT",
                    sourceId: captureReqId,
                    template: templateId || undefined,
                  });
                  setTasks((prev) => [...prev, created]);
                  setSelectedId(created.id);
                  setError(null);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Capture failed");
                }
              })();
            }}
            className="rounded border px-3 py-1.5 disabled:opacity-50"
          >
            Capture task
          </button>
        </div>

        {error ? (
          <p role="alert" className="mt-2 text-red-600">
            {error}
          </p>
        ) : null}
        {loading ? <p className="mt-4">Loading tasks…</p> : null}

        {!loading && view === "list" ? (
          <div data-testid="task-list" className="mt-4 flex flex-col gap-1">
            {tasks
              .filter((t) => !t.archivedAt)
              .map((t) => (
                <div key={t.id} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">{renderCard(t)}</div>
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    {t.status}
                  </span>
                </div>
              ))}
            {tasks.filter((t) => !t.archivedAt).length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No tasks yet. Create the first one above.</p>
            ) : null}
          </div>
        ) : null}

        {!loading && view === "board" ? (
          <div data-testid="task-board" className="mt-4 flex gap-3 overflow-x-auto">
            {BOARD_COLUMNS.map((status) => (
              <div
                key={status}
                data-testid={`board-column-${status}`}
                className="w-52 shrink-0 rounded border p-2"
              >
                <p
                  className="text-xs font-semibold tracking-wide"
                  style={{ color: "var(--muted)" }}
                >
                  {status.replace("_", " ")}
                </p>
                <div className="mt-2 flex flex-col gap-1">
                  {tasks
                    .filter((t) => !t.archivedAt && t.status === status)
                    .map((t) => renderCard(t))}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {selected ? (
          <section aria-label="Selected task" className="mt-6 rounded border p-3">
            <p className="font-medium">
              {selected.key} — {selected.title}
            </p>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              {selected.kind} · {selected.type} · {selected.priority} · {selected.status}
              {selected.verified ? " · VERIFIED" : " · not verified"}
            </p>
            {selected.description ? <p className="mt-1">{selected.description}</p> : null}
            <div className="mt-2 flex flex-wrap gap-1">
              {TASK_STATUS_VALUES.filter((s) => s !== selected.status).map((s) => (
                <button
                  key={s}
                  type="button"
                  data-testid={`transition-${s}`}
                  onClick={() => void handleTransition(selected, s)}
                  className="rounded border px-2 py-1 text-xs"
                >
                  → {s.replace("_", " ")}
                </button>
              ))}
              {!selected.archivedAt ? (
                <button
                  type="button"
                  data-testid="task-archive-button"
                  onClick={() => void handleArchive(selected)}
                  className="rounded border px-2 py-1 text-xs"
                >
                  Archive
                </button>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

import { useEffect, useState, type JSX } from "react";
import {
  DEFAULT_TASK_WORKFLOW,
  ESTIMATE_UNIT_VALUES,
  isValidTransition,
  TASK_PRIORITY_VALUES,
  TASK_SOURCE_KIND_VALUES,
  TASK_STATUS_VALUES,
  TASK_TYPE_VALUES,
  TASK_VERIFICATION_RESULT_VALUES,
  upstreamBlockers,
  VERIFICATION_METHOD_VALUES,
  type EstimateUnit,
  type MemberDto,
  type TaskActivityDto,
  type AssignmentSuggestion,
  type TaskCommentDto,
  type TaskDependencyDto,
  type TaskDto,
  type TaskSourceKind,
  type TaskStatus,
  type TaskVerificationDto,
  type SprintSummaryDto,
  type TaskVerificationResult,
  type VerificationMethod,
  type TaskTrace,
  type TaskAttachmentDto,
  type TaskBrief,
  buildThreads,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { openEntityInGraph } from "@/components/ide/graph/open-in-graph";

import {
  addTaskComment,
  archiveTask,
  createDependency,
  createVerification,
  getAssignmentSuggestions,
  getTaskHistory,
  linkTaskSource,
  listDependencies,
  listTaskComments,
  listVerifications,
  listAttachments,
  removeDependency,
  transitionTask,
  unlinkTaskSource,
  updateTask,
} from "@/lib/api/tasks";
import {
  getTaskTrace as fetchTaskTrace,
  createAttachment as createAttachmentApi,
  deleteAttachment as deleteAttachmentApi,
  generateTaskBrief as generateTaskBriefApi,
} from "@/lib/api/tasks";
import { apiFetch } from "@/lib/api-client";

// Split from execution-studio.tsx by the Validation & Refactor Sweep
// (S3b, doc 180): verbatim move; props unchanged. Imports mirror the
// original file (unused ones are pruned by diagnostics).

export function TaskEditorPanel({
  task,
  allTasks,
  sprints,
  workspaceId,
  onSaved,
  onArchived,
  onReload,
  onSelectTask,
}: {
  task: TaskDto;
  allTasks: TaskDto[];
  sprints: SprintSummaryDto[];
  workspaceId: string;
  onSaved: (task: TaskDto) => void;
  onArchived: (task: TaskDto) => void;
  onReload: () => Promise<void>;
  onSelectTask?: (id: string) => void;
}): JSX.Element {
  const ide = useIde();
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [type, setType] = useState<TaskDto["type"]>(task.type);
  const [priority, setPriority] = useState<TaskDto["priority"]>(task.priority);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [cancelReason, setCancelReason] = useState("");
  const [assigneeId, setAssigneeId] = useState(task.assigneeId ?? "");
  const [parentId, setParentId] = useState(task.parentId ?? "");
  const [estimateValue, setEstimateValue] = useState(
    task.estimateValue != null ? String(task.estimateValue) : "",
  );
  const [estimateUnit, setEstimateUnit] = useState<EstimateUnit>(task.estimateUnit);
  const [estimateUncertain, setEstimateUncertain] = useState(task.estimateUncertain);
  const [dueDate, setDueDate] = useState(task.dueDate ? task.dueDate.slice(0, 10) : "");
  const [startDate, setStartDate] = useState(task.startDate ? task.startDate.slice(0, 10) : "");
  const [sprintId, setSprintId] = useState(task.sprintId ?? "");
  const [criteriaText, setCriteriaText] = useState(task.acceptanceCriteria.join("\n"));
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [verifications, setVerifications] = useState<TaskVerificationDto[]>([]);
  const [verMethod, setVerMethod] = useState<VerificationMethod>("MANUAL_REVIEW");
  const [verResult, setVerResult] = useState<TaskVerificationResult>("PENDING");
  const [verEvidence, setVerEvidence] = useState("");
  const [verReviewer, setVerReviewer] = useState("");
  const [suggestions, setSuggestions] = useState<AssignmentSuggestion[]>([]);
  const [deps, setDeps] = useState<TaskDependencyDto[]>([]);
  const [depTargetId, setDepTargetId] = useState("");
  const [depDirection, setDepDirection] = useState<
    "BLOCKS" | "BLOCKED_BY" | "RELATES_TO" | "DUPLICATES" | "SUPERSEDES"
  >("BLOCKED_BY");
  const [trace, setTrace] = useState<TaskTrace | null>(null);
  const [comments, setComments] = useState<TaskCommentDto[]>([]);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [mentionTarget, setMentionTarget] = useState("");
  const [attachments, setAttachments] = useState<TaskAttachmentDto[]>([]);
  const [attachName, setAttachName] = useState("");
  const [attachMime, setAttachMime] = useState("text/plain");
  const [attachSize, setAttachSize] = useState("1024");
  const [brief, setBrief] = useState<TaskBrief | null>(null);
  const [activity, setActivity] = useState<TaskActivityDto[]>([]);
  const [commentText, setCommentText] = useState("");
  const [linkKind, setLinkKind] = useState<TaskSourceKind>("REQUIREMENT");
  const [linkId, setLinkId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (workspaceId) {
      void apiFetch<MemberDto[]>(`/workspaces/${workspaceId}/members`)
        .then((m) => alive && setMembers(m))
        .catch(() => undefined);
    }
    void listTaskComments(task.id)
      .then((c) => alive && setComments(c))
      .catch(() => undefined);
    void listAttachments(task.id)
      .then((a) => alive && setAttachments(a))
      .catch(() => undefined);
    void listVerifications(task.id)
      .then((v) => alive && setVerifications(v))
      .catch(() => undefined);
    void listDependencies(task.id)
      .then((d) => alive && setDeps(d))
      .catch(() => undefined);
    void getAssignmentSuggestions(task.id)
      .then((s) => alive && setSuggestions(s))
      .catch(() => undefined);
    void getTaskHistory(task.id)
      .then((h) => alive && setActivity(h))
      .catch(() => undefined);
    void fetchTaskTrace(task.id)
      .then((t) => alive && setTrace(t))
      .catch(() => alive && setTrace(null));
    return () => {
      alive = false;
    };
  }, [task.id, workspaceId]);

  // Valid parent kinds for this task's kind (client-side convenience; the
  // server revalidates on save).
  const parentOptions = allTasks.filter((t) => {
    if (t.id === task.id) return false;
    if (task.kind === "EPIC") return false;
    if (task.kind === "TASK") return t.kind === "EPIC";
    return t.kind === "TASK";
  });

  async function handleSave(): Promise<void> {
    setSaving(true);
    setError(null);
    setSavedNote(null);
    setConflict(false);
    try {
      const parsedEstimate = estimateValue.trim() === "" ? undefined : Number(estimateValue);
      const updated = await updateTask(task.id, {
        title: title.trim() || task.title,
        description,
        type,
        priority,
        kind: task.kind,
        assigneeId: assigneeId || null,
        parentId: parentId || null,
        estimate:
          parsedEstimate == null || Number.isNaN(parsedEstimate)
            ? { unit: estimateUnit, uncertain: estimateUncertain }
            : { value: parsedEstimate, unit: estimateUnit, uncertain: estimateUncertain },
        dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`).toISOString() : undefined,
        clearDueDate: !dueDate && !!task.dueDate,
        startDate: startDate ? new Date(`${startDate}T00:00:00.000Z`).toISOString() : undefined,
        clearStartDate: !startDate && !!task.startDate,
        sprintId: sprintId || null,
        acceptanceCriteria: criteriaText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        version: task.version,
      });
      let current = updated;
      if (status !== task.status) {
        try {
          current = await transitionTask(task.id, {
            toStatus: status,
            version: updated.version,
            reason: cancelReason || undefined,
          });
        } catch (err) {
          setError(
            `Fields saved, but status change was rejected: ${err instanceof Error ? err.message : "transition failed"}`,
          );
          onSaved(updated);
          return;
        }
      }
      onSaved(current);
      setSavedNote(`Saved ${current.key} (v${current.version}).`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Save failed";
      setError(message);
      if (/modified by someone else/i.test(message) || /\b409\b/.test(message)) {
        setConflict(true);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAddComment(): Promise<void> {
    const text = commentText.trim();
    if (!text) return;
    try {
      const created = await addTaskComment(task.id, {
        body: text,
        ...(replyToId ? { parentId: replyToId } : {}),
      });
      setComments((prev) => [...prev, created]);
      setCommentText("");
      setReplyToId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add comment");
    }
  }

  async function handleAddAttachment(): Promise<void> {
    if (!attachName.trim()) return;
    try {
      const created = await createAttachmentApi(task.id, {
        fileName: attachName.trim(),
        mimeType: attachMime.trim() || "application/octet-stream",
        sizeBytes: Math.max(0, Number(attachSize) || 0),
      });
      setAttachments((prev) => [...prev, created]);
      setAttachName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add attachment");
    }
  }

  async function handleDeleteAttachment(attachmentId: string): Promise<void> {
    try {
      await deleteAttachmentApi(task.id, attachmentId);
      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove attachment");
    }
  }

  async function handleGenerateBrief(): Promise<void> {
    try {
      setBrief(await generateTaskBriefApi(task.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate brief");
    }
  }

  return (
    <section
      aria-label="Task editor"
      data-testid="task-editor"
      className="mt-6 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm"
    >
      <div className="flex items-center gap-2">
        <p className="font-medium">
          {task.key} — {task.kind}
          {task.verified ? " · VERIFIED" : " · not verified"}
        </p>
        <span className="ml-auto flex gap-1">
          {!task.archivedAt ? (
            <button
              type="button"
              data-testid="task-archive-button"
              onClick={() => {
                void archiveTask(task.id)
                  .then(onArchived)
                  .catch((err: unknown) =>
                    setError(err instanceof Error ? err.message : "Archive failed"),
                  );
              }}
              className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
            >
              Archive
            </button>
          ) : null}
        </span>
      </div>

      {/* 3.10.18: "Why this exists" traceability — Brain chain, read-only. */}
      <div data-testid="trace-panel" className="mt-3 rounded-lg border border-outline-variant p-3">
        <p className="font-medium">Why this exists</p>
        {trace ? (
          <div className="mt-1 space-y-1 text-sm">
            {trace.requirement ? (
              <p data-testid="trace-requirement">
                <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  Requirement:{" "}
                </span>
                {trace.requirement.title} — {trace.requirement.statement}
              </p>
            ) : (
              <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                No linked requirement.
              </p>
            )}
            {trace.requirement ? (
              <button
                type="button"
                data-testid="task-open-in-graph"
                onClick={() =>
                  trace.requirement &&
                  openEntityInGraph(ide, trace.requirement.id, "Task Management")
                }
                className="mt-1 rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container"
              >
                Open in Impact Graph
              </button>
            ) : null}
            {trace.decision ? (
              <p data-testid="trace-decision">
                <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  Decision:{" "}
                </span>
                {trace.decision.title} → {trace.decision.choice}
                {trace.decision.rationale ? ` (${trace.decision.rationale})` : ""}
              </p>
            ) : null}
            {trace.milestone ? (
              <p data-testid="trace-milestone">
                <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  Milestone:{" "}
                </span>
                {trace.milestone.title} — {Math.round(trace.milestone.progress * 100)}% (
                {trace.milestone.doneTasks}/{trace.milestone.totalTasks} tasks done)
              </p>
            ) : null}
            {trace.roadmapItem ? (
              <p data-testid="trace-roadmap">
                <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  Roadmap item:{" "}
                </span>
                {trace.roadmapItem.title}
              </p>
            ) : null}
            <p data-testid="trace-verifications" className="text-xs">
              Verification: {trace.verifications.passed} passed · {trace.verifications.pending}{" "}
              pending · {trace.verifications.failed} failed (of {trace.verifications.total})
            </p>
            {trace.downstream.length > 0 ? (
              <p data-testid="trace-downstream" className="text-xs">
                Delay affects:{" "}
                {trace.downstream.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className="mr-1 underline"
                    onClick={() => onSelectTask?.(d.id)}
                  >
                    {d.key}
                  </button>
                ))}
              </p>
            ) : (
              <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                No downstream dependents.
              </p>
            )}
            {trace.rationale ? (
              <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                Rationale: {trace.rationale}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
            No traceability data.
          </p>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="col-span-2 block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Title
          </span>
          <input
            data-testid="editor-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          />
        </label>
        <label className="col-span-2 block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Description
          </span>
          <textarea
            data-testid="editor-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          />
        </label>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Type
          </span>
          <select
            data-testid="editor-type"
            value={type}
            onChange={(e) => setType(e.target.value as TaskDto["type"])}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          >
            {TASK_TYPE_VALUES.map((t) => (
              <option key={t} value={t}>
                {t.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Priority
          </span>
          <select
            data-testid="editor-priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskDto["priority"])}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          >
            {TASK_PRIORITY_VALUES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Status
          </span>
          <select
            data-testid="editor-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as TaskStatus)}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          >
            {TASK_STATUS_VALUES.map((s) => {
              const allowed =
                s === task.status || isValidTransition(DEFAULT_TASK_WORKFLOW, task.status, s);
              return (
                <option key={s} value={s} disabled={!allowed}>
                  {s.replace("_", " ")}
                  {allowed ? "" : " (not allowed)"}
                </option>
              );
            })}
          </select>
        </label>
        {status === "CANCELLED" ? (
          <label className="block">
            <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              Cancellation reason (required)
            </span>
            <input
              data-testid="editor-cancel-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
            />
          </label>
        ) : null}
        <label className="block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Assignee
          </span>
          <select
            data-testid="editor-assignee"
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          >
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name} ({m.email})
              </option>
            ))}
          </select>
        </label>
        {suggestions.length > 0 ? (
          <div className="col-span-2" data-testid="assignment-suggestions">
            <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              Suggested (recorded skills + capacity only — you choose):
            </p>
            <ul className="mt-1 flex flex-col gap-1">
              {suggestions.slice(0, 3).map((s) => {
                const member = members.find((m) => m.userId === s.userId);
                return (
                  <li key={s.userId}>
                    <button
                      type="button"
                      data-testid={`suggestion-${s.userId}`}
                      onClick={() => setAssigneeId(s.userId)}
                      className="rounded-lg border border-outline-variant px-2 py-1 text-left text-xs"
                    >
                      {member?.name ?? s.userId} (score {s.score})
                      {s.reasons.length ? ` — ${s.reasons.join("; ")}` : ""}
                      {s.missingInfo.length ? ` · missing: ${s.missingInfo.join("; ")}` : ""}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        <label className="block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Parent / Epic
          </span>
          <select
            data-testid="editor-parent"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          >
            <option value="">None</option>
            {parentOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.key} — {t.title}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Sprint
          </span>
          <select
            data-testid="editor-sprint"
            value={sprintId}
            onChange={(e) => setSprintId(e.target.value)}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          >
            <option value="">None (backlog)</option>
            {sprints.map((s) => (
              <option key={s.sprint.id} value={s.sprint.id}>
                {s.sprint.name} ({s.sprint.status})
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <label className="block flex-1">
            <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              Estimate
            </span>
            <input
              data-testid="editor-estimate"
              type="number"
              min="0"
              step="any"
              value={estimateValue}
              onChange={(e) => setEstimateValue(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
            />
          </label>
          <select
            data-testid="editor-estimate-unit"
            value={estimateUnit}
            onChange={(e) => setEstimateUnit(e.target.value as EstimateUnit)}
            className="rounded-lg border border-outline-variant px-2 py-1.5"
          >
            {ESTIMATE_UNIT_VALUES.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 pb-1.5 text-xs">
            <input
              type="checkbox"
              checked={estimateUncertain}
              onChange={(e) => setEstimateUncertain(e.target.checked)}
            />
            uncertain
          </label>
        </div>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Due date
          </span>
          <input
            data-testid="editor-due-date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          />
        </label>
        <label className="block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Start date
          </span>
          <input
            data-testid="editor-start-date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          />
        </label>
        <label className="col-span-2 block">
          <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Acceptance criteria (one per line)
          </span>
          <textarea
            data-testid="editor-criteria"
            value={criteriaText}
            onChange={(e) => setCriteriaText(e.target.value)}
            rows={3}
            className="mt-0.5 w-full rounded-lg border border-outline-variant px-2 py-1.5"
          />
        </label>
      </div>

      <div className="mt-3">
        <p className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
          SOURCE LINKS
        </p>
        <ul className="mt-1 flex flex-col gap-1">
          {task.sourceLinks.map((l) => (
            <li key={`${l.kind}:${l.id}`} className="flex items-center gap-2 text-sm">
              <span className="rounded-lg border border-outline-variant px-1 text-xs">
                {l.kind}
              </span>
              <span className="min-w-0 flex-1 truncate">{l.label ?? l.id}</span>
              <button
                type="button"
                data-testid={`unlink-${l.kind}-${l.id}`}
                onClick={() => {
                  void unlinkTaskSource(task.id, l)
                    .then(onSaved)
                    .catch((err: unknown) =>
                      setError(err instanceof Error ? err.message : "Unlink failed"),
                    );
                }}
                className="rounded-lg border border-outline-variant px-1.5 text-xs"
              >
                Unlink
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-1">
          <select
            data-testid="editor-link-kind"
            value={linkKind}
            onChange={(e) => setLinkKind(e.target.value as TaskSourceKind)}
            className="rounded-lg border border-outline-variant px-2 py-1"
          >
            {TASK_SOURCE_KIND_VALUES.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <input
            data-testid="editor-link-id"
            value={linkId}
            onChange={(e) => setLinkId(e.target.value)}
            placeholder="Source id"
            className="flex-1 rounded-lg border border-outline-variant px-2 py-1"
          />
          <button
            type="button"
            data-testid="editor-link-add"
            disabled={!linkId.trim()}
            onClick={() => {
              void linkTaskSource(task.id, { kind: linkKind, id: linkId.trim() })
                .then((updated) => {
                  onSaved(updated);
                  setLinkId("");
                })
                .catch((err: unknown) =>
                  setError(err instanceof Error ? err.message : "Link failed"),
                );
            }}
            className="rounded-lg border border-outline-variant px-2 py-1 disabled:opacity-50"
          >
            Link
          </button>
        </div>
      </div>

      {/* 3.10.21: context (parent epic / sprint) + AI task brief + attachments. */}
      <div className="mt-4" data-testid="editor-context">
        <p className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
          CONTEXT
        </p>
        <p className="mt-1 text-xs">
          {(() => {
            const parent = task.parentId ? allTasks.find((t) => t.id === task.parentId) : undefined;
            const sprint = task.sprintId
              ? sprints.find((s) => s.sprint.id === task.sprintId)
              : undefined;
            return (
              <>
                {parent ? (
                  <>
                    Epic/parent: {parent.key} — {parent.title} ·{" "}
                  </>
                ) : null}
                {sprint ? (
                  <>
                    Sprint: {sprint.sprint.name} ({sprint.sprint.status}) ·{" "}
                  </>
                ) : null}
                Links: {task.sourceLinks.length}
              </>
            );
          })()}
        </p>
        <button
          type="button"
          data-testid="brief-generate"
          className="mt-1 rounded-lg border border-outline-variant px-2 py-1 text-xs"
          onClick={() => void handleGenerateBrief()}
        >
          Generate brief
        </button>
        {brief ? (
          <div
            data-testid="brief-panel"
            className="mt-1 rounded-lg border border-outline-variant p-2 text-xs"
          >
            <p className="font-medium">{brief.summary}</p>
            <ul className="mt-1 list-disc pl-4">
              {brief.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <div className="mt-4" data-testid="editor-attachments">
        <p className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
          ATTACHMENTS
        </p>
        <ul className="mt-1 flex flex-col gap-1">
          {attachments.map((a) => (
            <li
              key={a.id}
              data-testid="attachment-row"
              className="flex items-center gap-2 rounded bg-surface-container px-2 py-1 text-xs"
            >
              <span>
                {a.fileName} ({a.mimeType}, {a.sizeBytes}B)
              </span>
              <button
                type="button"
                data-testid="attachment-delete"
                className="ml-auto rounded-lg border border-outline-variant px-1.5"
                onClick={() => void handleDeleteAttachment(a.id)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-1 flex flex-wrap gap-1">
          <input
            data-testid="attachment-name"
            value={attachName}
            onChange={(e) => setAttachName(e.target.value)}
            placeholder="file-name.txt"
            className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
          />
          <input
            data-testid="attachment-mime"
            value={attachMime}
            onChange={(e) => setAttachMime(e.target.value)}
            className="w-36 rounded-lg border border-outline-variant px-2 py-1 text-xs"
          />
          <input
            data-testid="attachment-size"
            value={attachSize}
            onChange={(e) => setAttachSize(e.target.value)}
            inputMode="numeric"
            className="w-20 rounded-lg border border-outline-variant px-2 py-1 text-xs"
          />
          <button
            type="button"
            data-testid="attachment-add-button"
            disabled={!attachName.trim()}
            className="rounded-lg border border-outline-variant px-2 py-1 text-xs disabled:opacity-50"
            onClick={() => void handleAddAttachment()}
          >
            Attach
          </button>
        </div>
      </div>

      <div className="mt-4">
        <p className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
          COMMENTS
        </p>
        <ul className="mt-1 flex flex-col gap-1" data-testid="editor-comments">
          {buildThreads(comments).map((thread) => (
            <li key={thread.comment.id}>
              <div className="rounded bg-surface-container px-2 py-1">
                <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  {new Date(thread.comment.createdAt).toLocaleString()}
                </span>{" "}
                {thread.comment.body}{" "}
                <button
                  type="button"
                  data-testid="comment-reply"
                  className="rounded-lg border border-outline-variant px-1.5 text-xs"
                  onClick={() => setReplyToId(thread.comment.id)}
                >
                  Reply
                </button>
              </div>
              {thread.replies.map((r) => (
                <div
                  key={r.id}
                  className="ml-4 mt-1 rounded bg-surface-container px-2 py-1"
                  data-testid="comment-reply-row"
                >
                  <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                    {new Date(r.createdAt).toLocaleString()}
                  </span>{" "}
                  {r.body}{" "}
                  <button
                    type="button"
                    data-testid="comment-reply"
                    className="rounded-lg border border-outline-variant px-1.5 text-xs"
                    onClick={() => setReplyToId(thread.comment.id)}
                  >
                    Reply
                  </button>
                </div>
              ))}
            </li>
          ))}
        </ul>
        {replyToId ? (
          <p className="mt-1 text-xs">
            Replying…{" "}
            <button type="button" className="underline" onClick={() => setReplyToId(null)}>
              cancel
            </button>
          </p>
        ) : null}
        <div className="mt-1 flex flex-wrap gap-1">
          <select
            data-testid="comment-mention-target"
            value={mentionTarget}
            onChange={(e) => setMentionTarget(e.target.value)}
            className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
          >
            <option value="">Mention…</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="comment-mention-insert"
            disabled={!mentionTarget}
            className="rounded-lg border border-outline-variant px-2 py-1 text-xs disabled:opacity-50"
            onClick={() => {
              setCommentText(
                (prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}@${mentionTarget} `,
              );
            }}
          >
            Insert mention
          </button>
        </div>
        <div className="mt-1 flex gap-1">
          <input
            data-testid="editor-comment-input"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Add a comment…"
            className="flex-1 rounded-lg border border-outline-variant px-2 py-1"
          />
          <button
            type="button"
            data-testid="editor-comment-add"
            disabled={!commentText.trim()}
            onClick={() => void handleAddComment()}
            className="rounded-lg border border-outline-variant px-2 py-1 disabled:opacity-50"
          >
            Comment
          </button>
        </div>
      </div>

      <div className="mt-4">
        <p className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
          ACTIVITY
        </p>
        <ul
          className="mt-1 flex flex-col gap-0.5 text-xs"
          data-testid="editor-activity"
          style={{ color: "var(--on-surface-variant)" }}
        >
          {activity
            .slice()
            .reverse()
            .map((a) => {
              const before = (a.beforeJson ?? {}) as Record<string, unknown>;
              const after = (a.afterJson ?? {}) as Record<string, unknown>;
              const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
                (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
              );
              return (
                <li key={a.id}>
                  {new Date(a.createdAt).toLocaleString()} — {a.action}
                  {keys.length > 0 ? (
                    <span data-testid="activity-diff">
                      {" "}
                      ·{" "}
                      {keys.map((k) => (
                        <span key={k}>
                          {k}: {JSON.stringify(before[k] ?? null)} →{" "}
                          {JSON.stringify(after[k] ?? null)}{" "}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </li>
              );
            })}
        </ul>
      </div>

      {/* 3.10.9: verification records. DONE ≠ VERIFIED — evidence is recorded, never inferred. */}
      <div className="mt-4" data-testid="verification-panel">
        <p className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
          VERIFICATION {task.verified ? "· VERIFIED" : "· not verified"}
        </p>
        <ul className="mt-1 flex flex-col gap-1">
          {verifications.map((v) => (
            <li key={v.id} className="rounded bg-surface-container px-2 py-1">
              <span className="text-xs font-medium">{v.result}</span>{" "}
              <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                {v.method} · {new Date(v.createdAt).toLocaleString()}
              </span>
              <span className="block text-sm">{v.evidence}</span>
              {v.criteriaSnapshot.length > 0 ? (
                <span className="block text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  Criteria: {v.criteriaSnapshot.join("; ")}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <select
            data-testid="verification-method"
            value={verMethod}
            onChange={(e) => setVerMethod(e.target.value as VerificationMethod)}
            className="rounded-lg border border-outline-variant px-2 py-1"
          >
            {VERIFICATION_METHOD_VALUES.map((m) => (
              <option key={m} value={m}>
                {m.replaceAll("_", " ")}
              </option>
            ))}
          </select>
          <select
            data-testid="verification-result"
            value={verResult}
            onChange={(e) => setVerResult(e.target.value as TaskVerificationResult)}
            className="rounded-lg border border-outline-variant px-2 py-1"
          >
            {TASK_VERIFICATION_RESULT_VALUES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <select
            data-testid="verification-reviewer"
            value={verReviewer}
            onChange={(e) => setVerReviewer(e.target.value)}
            className="rounded-lg border border-outline-variant px-2 py-1"
          >
            <option value="">Reviewer (required for WAIVED)</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </select>
          <input
            data-testid="verification-evidence"
            value={verEvidence}
            onChange={(e) => setVerEvidence(e.target.value)}
            placeholder="Evidence (link, test result, note…)"
            className="rounded-lg border border-outline-variant px-2 py-1"
          />
        </div>
        <button
          type="button"
          data-testid="verification-record-button"
          disabled={!verEvidence.trim()}
          onClick={() => {
            void createVerification(task.id, {
              method: verMethod,
              result: verResult,
              evidence: verEvidence.trim(),
              reviewerId: verReviewer || undefined,
            })
              .then(async (created) => {
                setVerifications((prev) => [...prev, created]);
                setVerEvidence("");
                setError(null);
                await onReload();
              })
              .catch((err: unknown) =>
                setError(err instanceof Error ? err.message : "Could not record verification"),
              );
          }}
          className="mt-2 rounded-lg border border-outline-variant px-2 py-1 disabled:opacity-50"
        >
          Record verification
        </button>
      </div>

      {/* 3.10.10: dependencies + advisory blocked propagation (never auto-status). */}
      <div className="mt-4" data-testid="dependencies-panel">
        <p className="text-xs font-semibold" style={{ color: "var(--on-surface-variant)" }}>
          DEPENDENCIES
        </p>
        {(() => {
          const statusById = new Map(allTasks.map((t) => [t.id, t.status]));
          const blockers = upstreamBlockers(deps, task.id).filter(
            (id) => statusById.get(id) === "BLOCKED",
          );
          return blockers.length > 0 ? (
            <p role="alert" className="mt-1 text-sm text-amber-600">
              Advisory: blocked by{" "}
              {blockers.map((id) => allTasks.find((t) => t.id === id)?.key ?? id).join(", ")} —
              status is not changed automatically.
            </p>
          ) : null;
        })()}
        <ul className="mt-1 flex flex-col gap-1">
          {deps.map((d) => {
            const otherId = d.fromTaskId === task.id ? d.toTaskId : d.fromTaskId;
            const other = allTasks.find((t) => t.id === otherId);
            const label =
              d.type === "BLOCKS"
                ? d.fromTaskId === task.id
                  ? `Blocks ${other?.key ?? otherId}`
                  : `Blocked by ${other?.key ?? otherId}`
                : `${d.type.replaceAll("_", " ")} ${other?.key ?? otherId}`;
            return (
              <li key={d.id} className="flex items-center gap-2 text-sm">
                <span className="flex-1">
                  {label}
                  {other ? ` — ${other.title}` : ""}
                </span>
                <button
                  type="button"
                  data-testid={`dep-remove-${d.id}`}
                  onClick={() => {
                    void removeDependency(task.id, d.id)
                      .then(() => setDeps((prev) => prev.filter((x) => x.id !== d.id)))
                      .catch((err: unknown) =>
                        setError(
                          err instanceof Error ? err.message : "Could not remove dependency",
                        ),
                      );
                  }}
                  className="rounded-lg border border-outline-variant px-1.5 text-xs"
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex flex-wrap gap-1">
          <select
            data-testid="dep-direction"
            value={depDirection}
            onChange={(e) => setDepDirection(e.target.value as typeof depDirection)}
            className="rounded-lg border border-outline-variant px-2 py-1"
          >
            <option value="BLOCKED_BY">Blocked by</option>
            <option value="BLOCKS">Blocks</option>
            <option value="RELATES_TO">Relates to</option>
            <option value="DUPLICATES">Duplicates</option>
            <option value="SUPERSEDES">Supersedes</option>
          </select>
          <select
            data-testid="dep-target"
            value={depTargetId}
            onChange={(e) => setDepTargetId(e.target.value)}
            className="flex-1 rounded-lg border border-outline-variant px-2 py-1"
          >
            <option value="">Select task…</option>
            {allTasks
              .filter((t) => t.id !== task.id && !t.archivedAt)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.key} — {t.title}
                </option>
              ))}
          </select>
          <button
            type="button"
            data-testid="dep-add-button"
            disabled={!depTargetId}
            onClick={() => {
              void (async () => {
                try {
                  const created =
                    depDirection === "BLOCKED_BY"
                      ? await createDependency(depTargetId, { toTaskId: task.id, type: "BLOCKS" })
                      : await createDependency(task.id, {
                          toTaskId: depTargetId,
                          type: depDirection,
                        });
                  setDeps((prev) => [...prev, created]);
                  setDepTargetId("");
                  setError(null);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not add dependency");
                }
              })();
            }}
            className="rounded-lg border border-outline-variant px-2 py-1 disabled:opacity-50"
          >
            Add
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-error">
          {error}
          {conflict ? (
            <>
              {" "}
              <button
                type="button"
                data-testid="editor-reload"
                onClick={() => void onReload()}
                className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs"
              >
                Reload latest
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      {savedNote ? <p className="mt-2 text-emerald-600">{savedNote}</p> : null}

      <button
        type="button"
        data-testid="editor-save"
        disabled={saving}
        onClick={() => void handleSave()}
        className="mt-3 rounded-lg border border-outline-variant px-3 py-1.5 font-medium disabled:opacity-50"
      >
        {saving ? "Saving…" : "Save changes"}
      </button>
    </section>
  );
}

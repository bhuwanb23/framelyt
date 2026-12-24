"use client";

import { useEffect, useState } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { openEntityInGraph } from "@/components/ide/graph/open-in-graph";
import {
  REQUIREMENT_LIFECYCLE_TRANSITIONS,
  type RequirementDto,
  type RequirementLifecycle,
  type RequirementReviseAction,
  type RequirementType,
  type ReviseRequirementOutput,
} from "@onesource/shared";
import { bulkCreateRequirements, revisePreview, updateRequirement } from "@/lib/api/requirements";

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
const RISKS = ["", "LOW", "MEDIUM", "HIGH"] as const;
const VERIFICATION = ["", "TEST", "INSPECTION", "ANALYSIS", "DEMONSTRATION"] as const;

const AI_ACTIONS: Array<{ action: RequirementReviseAction; label: string }> = [
  { action: "CLARIFY", label: "Clarify with AI" },
  { action: "MAKE_TESTABLE", label: "Make testable" },
  { action: "GENERATE_CRITERIA", label: "Generate criteria" },
  { action: "EDGE_CASES", label: "Suggest edge cases" },
  { action: "IDENTIFY_ASSUMPTIONS", label: "Identify assumptions" },
  { action: "SPLIT", label: "Split requirement" },
  { action: "REWRITE_STORY", label: "Rewrite as user story" },
];

interface Props {
  requirement: RequirementDto | null;
  siblings: RequirementDto[];
  onChanged: (dto: RequirementDto) => void;
  onListChanged: () => void;
}

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-muted-foreground";

/** Stage 3.8.7 structured editor + 3.8.8 criteria + AI inline actions (preview → apply). */
export function RequirementsEditorPanel({
  requirement,
  siblings,
  onChanged,
  onListChanged,
}: Props) {
  const ide = useIde();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reqType, setReqType] = useState<RequirementType>("FUNCTIONAL");
  const [lifecycle, setLifecycle] = useState<RequirementLifecycle>("DRAFT");
  const [priority, setPriority] = useState("");
  const [scope, setScope] = useState<string>("CANDIDATE");
  const [parentId, setParentId] = useState("");
  const [rationale, setRationale] = useState("");
  const [businessObjective, setBusinessObjective] = useState("");
  const [targetUser, setTargetUser] = useState("");
  const [releaseTarget, setReleaseTarget] = useState("");
  const [riskLevel, setRiskLevel] = useState("");
  const [verificationMethod, setVerificationMethod] = useState("");
  const [openQuestions, setOpenQuestions] = useState("");
  const [criteriaException, setCriteriaException] = useState(false);
  const [newCriterionText, setNewCriterionText] = useState("");
  const [newCriterionFormat, setNewCriterionFormat] = useState<"GIVEN_WHEN_THEN" | "CHECKLIST">(
    "CHECKLIST",
  );
  const [preview, setPreview] = useState<ReviseRequirementOutput | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const version = requirement?.version;
  const reqId = requirement?.id;
  useEffect(() => {
    if (!requirement) return;
    setTitle(requirement.title);
    setDescription(requirement.description);
    setReqType(requirement.reqType);
    setLifecycle(requirement.lifecycle);
    setPriority(requirement.priority ?? "");
    setScope(requirement.scope);
    setParentId(requirement.parentId ?? "");
    setRationale(requirement.rationale ?? "");
    setBusinessObjective(requirement.businessObjective ?? "");
    setTargetUser(requirement.targetUser ?? "");
    setReleaseTarget(requirement.releaseTarget ?? "");
    setRiskLevel(requirement.riskLevel ?? "");
    setVerificationMethod(requirement.verificationMethod ?? "");
    setOpenQuestions(requirement.openQuestions.join("\n"));
    setCriteriaException(requirement.criteriaException);
    setPreview(null);
    setError(null);
    // Resync on identity/version change (post-save server truth).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reqId, version]);

  if (!requirement) {
    return (
      <p className="text-sm text-muted-foreground">
        Select a requirement to inspect it, or capture a new one.
      </p>
    );
  }
  const req = requirement;

  async function patch(patch: Parameters<typeof updateRequirement>[1]) {
    setError(null);
    try {
      onChanged(await updateRequirement(req.id, patch));
      return true;
    } catch {
      setError("Could not save. The requirement may have changed — reload and try again.");
      return false;
    }
  }

  async function handleSave() {
    await patch({
      title: title.trim() || undefined,
      description: description.trim() || undefined,
      reqType,
      lifecycle,
      priority: (priority || null) as "MUST" | "SHOULD" | "COULD" | "WONT" | null,
      scope: scope as (typeof SCOPES)[number],
      parentId: parentId || null,
      rationale: rationale.trim() || null,
      businessObjective: businessObjective.trim() || null,
      targetUser: targetUser.trim() || null,
      releaseTarget: releaseTarget.trim() || null,
      riskLevel: (riskLevel || null) as "LOW" | "MEDIUM" | "HIGH" | null,
      verificationMethod: (verificationMethod || null) as
        "TEST" | "INSPECTION" | "ANALYSIS" | "DEMONSTRATION" | null,
      openQuestions: openQuestions
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      criteriaException,
      expectedVersion: req.version,
    });
  }

  async function addCriterion() {
    const text = newCriterionText.trim();
    if (!text) return;
    const ok = await patch({
      acceptanceCriteria: [
        ...req.acceptanceCriteria,
        { id: crypto.randomUUID(), format: newCriterionFormat, text },
      ],
      expectedVersion: req.version,
    });
    if (ok) setNewCriterionText("");
  }

  async function removeCriterion(id: string) {
    await patch({
      acceptanceCriteria: req.acceptanceCriteria.filter((c) => c.id !== id),
      expectedVersion: req.version,
    });
  }

  async function runAction(action: RequirementReviseAction) {
    setBusy(action);
    setError(null);
    try {
      setPreview(await revisePreview(req.id, { action }));
    } catch {
      setError("AI action failed. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function applyText() {
    if (!preview) return;
    await patch({
      title: preview.revisedTitle ?? title,
      description: preview.revisedDescription ?? description,
      expectedVersion: req.version,
    });
  }

  async function applyCriteria() {
    if (!preview?.criteria?.length) return;
    await patch({
      acceptanceCriteria: [
        ...req.acceptanceCriteria,
        ...preview.criteria.map((c) => ({
          id: crypto.randomUUID(),
          format: c.format,
          text: c.text,
        })),
      ],
      expectedVersion: req.version,
    });
  }

  async function applyAssumptions() {
    if (!preview?.assumptions?.length) return;
    await patch({
      openQuestions: [...req.openQuestions, ...preview.assumptions.map((a) => `Assumption: ${a}`)],
      expectedVersion: req.version,
    });
  }

  async function applySplit() {
    if (!preview?.splitCandidates?.length) return;
    setError(null);
    try {
      await bulkCreateRequirements(req.projectId, {
        requirements: preview.splitCandidates.map((s) => ({
          title: s.title,
          description: s.description,
          origin: "SUGGESTED" as const,
          rationale: s.rationale,
          parentId: req.id,
        })),
      });
      setPreview(null);
      onListChanged();
    } catch {
      setError("Could not create split requirements. Try again.");
    }
  }

  return (
    <div aria-label="Requirement detail" className="flex max-w-2xl flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <h2 className="text-base font-semibold">{req.key || "REQ-?"}</h2>
        <span className="text-xs text-muted-foreground">
          {req.lifecycle} · version {req.version}
        </span>
      </div>
      <div>
        <button
          type="button"
          data-testid="requirement-open-in-graph"
          onClick={() => openEntityInGraph(ide, requirement.id, "Requirements")}
          className="rounded border px-2 py-1 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          Open in Impact Graph
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <label className={labelCls} htmlFor="req-edit-title">
        Title
      </label>
      <input
        id="req-edit-title"
        className={inputCls}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <label className={labelCls} htmlFor="req-edit-description">
        Description
      </label>
      <textarea
        id="req-edit-description"
        className={inputCls}
        rows={4}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <label className={labelCls} htmlFor="req-edit-type">
        Type
      </label>
      <select
        id="req-edit-type"
        className={inputCls}
        value={reqType}
        onChange={(e) => setReqType(e.target.value as RequirementType)}
      >
        {REQ_TYPES.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      <label className={labelCls} htmlFor="req-edit-lifecycle">
        Lifecycle
      </label>
      <select
        id="req-edit-lifecycle"
        className={inputCls}
        value={lifecycle}
        onChange={(e) => setLifecycle(e.target.value as RequirementLifecycle)}
      >
        {LIFECYCLES.map((l) => (
          <option key={l} value={l}>
            {l}
          </option>
        ))}
      </select>
      <label className={labelCls} htmlFor="req-edit-priority">
        Priority
      </label>
      <select
        id="req-edit-priority"
        className={inputCls}
        value={priority}
        onChange={(e) => setPriority(e.target.value)}
      >
        {PRIORITIES.map((p) => (
          <option key={p || "none"} value={p}>
            {p || "None"}
          </option>
        ))}
      </select>
      <label className={labelCls} htmlFor="req-edit-scope">
        Scope
      </label>
      <select
        id="req-edit-scope"
        className={inputCls}
        value={scope}
        onChange={(e) => setScope(e.target.value)}
      >
        {SCOPES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <label className={labelCls} htmlFor="req-edit-parent">
        Parent requirement
      </label>
      <select
        id="req-edit-parent"
        className={inputCls}
        value={parentId}
        onChange={(e) => setParentId(e.target.value)}
      >
        <option value="">(none)</option>
        {siblings
          .filter((r) => r.id !== req.id)
          .map((r) => (
            <option key={r.id} value={r.id}>
              {r.key} {r.title}
            </option>
          ))}
      </select>
      <label className={labelCls} htmlFor="req-edit-rationale">
        Rationale
      </label>
      <textarea
        id="req-edit-rationale"
        className={inputCls}
        rows={2}
        value={rationale}
        onChange={(e) => setRationale(e.target.value)}
      />
      <label className={labelCls} htmlFor="req-edit-objective">
        Business objective
      </label>
      <input
        id="req-edit-objective"
        className={inputCls}
        value={businessObjective}
        onChange={(e) => setBusinessObjective(e.target.value)}
      />
      <label className={labelCls} htmlFor="req-edit-target-user">
        Target user
      </label>
      <input
        id="req-edit-target-user"
        className={inputCls}
        value={targetUser}
        onChange={(e) => setTargetUser(e.target.value)}
      />
      <label className={labelCls} htmlFor="req-edit-release">
        Release target
      </label>
      <input
        id="req-edit-release"
        className={inputCls}
        value={releaseTarget}
        onChange={(e) => setReleaseTarget(e.target.value)}
      />
      <label className={labelCls} htmlFor="req-edit-risk">
        Risk level
      </label>
      <select
        id="req-edit-risk"
        className={inputCls}
        value={riskLevel}
        onChange={(e) => setRiskLevel(e.target.value)}
      >
        {RISKS.map((r) => (
          <option key={r || "none"} value={r}>
            {r || "None"}
          </option>
        ))}
      </select>
      <label className={labelCls} htmlFor="req-edit-verification">
        Verification method
      </label>
      <select
        id="req-edit-verification"
        className={inputCls}
        value={verificationMethod}
        onChange={(e) => setVerificationMethod(e.target.value)}
      >
        {VERIFICATION.map((v) => (
          <option key={v || "none"} value={v}>
            {v || "None"}
          </option>
        ))}
      </select>
      <label className={labelCls} htmlFor="req-edit-questions">
        Open questions (one per line)
      </label>
      <textarea
        id="req-edit-questions"
        className={inputCls}
        rows={3}
        value={openQuestions}
        onChange={(e) => setOpenQuestions(e.target.value)}
      />
      <label className="flex items-center gap-2 text-sm" htmlFor="req-edit-exception">
        <input
          id="req-edit-exception"
          type="checkbox"
          checked={criteriaException}
          onChange={(e) => setCriteriaException(e.target.checked)}
        />
        No acceptance criteria needed (exception)
      </label>
      <button
        type="button"
        className="self-start rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
        onClick={() => void handleSave()}
      >
        Save requirement
      </button>

      <div aria-label="Acceptance criteria" className="flex flex-col gap-2 border-t pt-3">
        <h3 className="text-sm font-semibold">Acceptance criteria</h3>
        {req.acceptanceCriteria.length === 0 ? (
          <p className="text-sm text-muted-foreground">No criteria yet.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {req.acceptanceCriteria.map((c) => (
              <li key={c.id} className="flex items-center gap-2 text-sm">
                <span className="text-xs text-muted-foreground">{c.format}</span>
                <span className="flex-1">{c.text}</span>
                <button
                  type="button"
                  aria-label={`Remove criterion ${c.text.slice(0, 30)}`}
                  className="rounded border px-1.5 text-xs"
                  onClick={() => void removeCriterion(c.id)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label className={labelCls} htmlFor="req-criterion-format">
            Criterion format
          </label>
          <select
            id="req-criterion-format"
            className={inputCls}
            value={newCriterionFormat}
            onChange={(e) =>
              setNewCriterionFormat(e.target.value as "GIVEN_WHEN_THEN" | "CHECKLIST")
            }
          >
            <option value="CHECKLIST">CHECKLIST</option>
            <option value="GIVEN_WHEN_THEN">GIVEN_WHEN_THEN</option>
          </select>
          <label className={labelCls} htmlFor="req-criterion-text">
            Criterion text
          </label>
          <input
            id="req-criterion-text"
            className={`${inputCls} flex-1`}
            value={newCriterionText}
            onChange={(e) => setNewCriterionText(e.target.value)}
            placeholder="Booking is persisted."
          />
          <button
            type="button"
            className="rounded border px-3 py-1.5 text-sm"
            onClick={() => void addCriterion()}
          >
            Add criterion
          </button>
        </div>
      </div>

      <div aria-label="AI editor actions" className="flex flex-col gap-2 border-t pt-3">
        <h3 className="text-sm font-semibold">AI actions (preview first)</h3>
        <div className="flex flex-wrap gap-2">
          {AI_ACTIONS.map(({ action, label }) => (
            <button
              key={action}
              type="button"
              className="rounded border px-2.5 py-1 text-xs"
              disabled={busy !== null}
              onClick={() => void runAction(action)}
            >
              {busy === action ? "Working…" : label}
            </button>
          ))}
        </div>
        {preview ? (
          <div aria-label="AI revision preview" className="flex flex-col gap-2 rounded border p-3">
            {preview.revisedTitle ? (
              <p className="text-sm">
                <strong>Title:</strong> {preview.revisedTitle}
              </p>
            ) : null}
            {preview.revisedDescription ? (
              <p className="text-sm">
                <strong>Description:</strong> {preview.revisedDescription}
              </p>
            ) : null}
            {preview.criteria?.length ? (
              <ul className="list-disc pl-5 text-sm">
                {preview.criteria.map((c, i) => (
                  <li key={i}>
                    ({c.format}) {c.text}
                  </li>
                ))}
              </ul>
            ) : null}
            {preview.splitCandidates?.length ? (
              <ul className="list-disc pl-5 text-sm">
                {preview.splitCandidates.map((s, i) => (
                  <li key={i}>
                    {s.title} — {s.description}
                  </li>
                ))}
              </ul>
            ) : null}
            {preview.assumptions?.length ? (
              <ul className="list-disc pl-5 text-sm">
                {preview.assumptions.map((a, i) => (
                  <li key={i}>Assumption: {a}</li>
                ))}
              </ul>
            ) : null}
            {preview.notes.map((n, i) => (
              <p key={i} className="text-xs text-muted-foreground">
                {n}
              </p>
            ))}
            <div className="flex flex-wrap gap-2">
              {preview.revisedTitle || preview.revisedDescription ? (
                <button
                  type="button"
                  className="rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
                  onClick={() => void applyText()}
                >
                  Apply revised text
                </button>
              ) : null}
              {preview.criteria?.length ? (
                <button
                  type="button"
                  className="rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
                  onClick={() => void applyCriteria()}
                >
                  Append criteria
                </button>
              ) : null}
              {preview.assumptions?.length ? (
                <button
                  type="button"
                  className="rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
                  onClick={() => void applyAssumptions()}
                >
                  Append assumptions
                </button>
              ) : null}
              {preview.splitCandidates?.length ? (
                <button
                  type="button"
                  className="rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
                  onClick={() => void applySplit()}
                >
                  Create split requirements
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

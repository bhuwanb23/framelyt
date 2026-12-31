"use client";

import { useEffect, useState } from "react";
import type { PrioritizationInput, RequirementDto } from "@onesource/shared";
import { updateRequirement } from "@/lib/api/requirements";

const METHODS = ["", "RICE", "ICE", "IMPACT_EFFORT", "CUSTOM"] as const;
const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-on-surface-variant";

interface Props {
  requirement: RequirementDto | null;
  onChanged: (dto: RequirementDto) => void;
}

function num(v: string): number | undefined {
  if (v.trim() === "") return undefined;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : undefined;
}
function str(n?: number): string {
  return n === undefined ? "" : String(n);
}

/**
 * Stage 3.8.13 prioritization editor: optional RICE/ICE/impact-effort/custom
 * inputs with explanation. The score is computed server-side on save and
 * shown read-only. MoSCoW lives in the editor's Priority select.
 */
export function RequirementsPrioritizationPanel({ requirement, onChanged }: Props) {
  const [method, setMethod] = useState("");
  const [reach, setReach] = useState("");
  const [impact, setImpact] = useState("");
  const [confidence, setConfidence] = useState("");
  const [effort, setEffort] = useState("");
  const [ease, setEase] = useState("");
  const [customScore, setCustomScore] = useState("");
  const [explanation, setExplanation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reqId = requirement?.id;
  const version = requirement?.version;
  useEffect(() => {
    if (!requirement) return;
    const p = requirement.prioritization;
    setMethod(p?.method ?? "");
    setReach(str(p?.reach));
    setImpact(str(p?.impact));
    setConfidence(str(p?.confidence));
    setEffort(str(p?.effort));
    setEase(str(p?.ease));
    setCustomScore(str(p?.customScore));
    setExplanation(p?.explanation ?? "");
    setError(null);
    // Resync on identity/version change (post-save server truth).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reqId, version]);

  if (!requirement) {
    return (
      <p className="text-sm text-on-surface-variant">Select a requirement to prioritize it.</p>
    );
  }
  const req = requirement;
  const score = req.prioritization?.score;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      let prioritization: PrioritizationInput | null = null;
      if (method) {
        const r = num(reach);
        const i = num(impact);
        const c = num(confidence);
        const e = num(effort);
        const ea = num(ease);
        const cs = num(customScore);
        prioritization = {
          method: method as PrioritizationInput["method"],
          ...(r !== undefined ? { reach: r } : {}),
          ...(i !== undefined ? { impact: i } : {}),
          ...(c !== undefined ? { confidence: c } : {}),
          ...(e !== undefined ? { effort: e } : {}),
          ...(ea !== undefined ? { ease: ea } : {}),
          ...(cs !== undefined ? { customScore: cs } : {}),
          ...(explanation.trim() ? { explanation: explanation.trim() } : {}),
        };
      }
      onChanged(await updateRequirement(req.id, { prioritization, expectedVersion: req.version }));
    } catch {
      setError("Could not save prioritization. Reload and try again.");
    } finally {
      setBusy(false);
    }
  }

  const field = (
    label: string,
    id: string,
    value: string,
    set: (v: string) => void,
    placeholder: string,
  ) => (
    <>
      <label className={labelCls} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={inputCls}
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
      />
    </>
  );

  return (
    <div aria-label="Prioritization" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Prioritization</h3>
      <p className="text-xs text-on-surface-variant">
        {score !== undefined
          ? `Score: ${score} (${req.prioritization?.method ?? ""})`
          : "No score computed yet — set a method, fill its inputs, and save."}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <label className={labelCls} htmlFor="req-prio-method">
        Prioritization method
      </label>
      <select
        id="req-prio-method"
        className={inputCls}
        value={method}
        onChange={(e) => setMethod(e.target.value)}
      >
        {METHODS.map((m) => (
          <option key={m || "none"} value={m}>
            {m || "(none)"}
          </option>
        ))}
      </select>
      {field("Reach", "req-prio-reach", reach, setReach, "e.g. 1000")}
      {field("Impact (0-10)", "req-prio-impact", impact, setImpact, "e.g. 3")}
      {field("Confidence (0-1)", "req-prio-confidence", confidence, setConfidence, "e.g. 0.8")}
      {field("Effort", "req-prio-effort", effort, setEffort, "e.g. 2")}
      {field("Ease (0-10)", "req-prio-ease", ease, setEase, "e.g. 7")}
      {field("Custom score", "req-prio-custom", customScore, setCustomScore, "e.g. 42")}
      <label className={labelCls} htmlFor="req-prio-explanation">
        Prioritization explanation
      </label>
      <textarea
        id="req-prio-explanation"
        className={inputCls}
        rows={2}
        value={explanation}
        onChange={(e) => setExplanation(e.target.value)}
        placeholder="Why this score — evidence, assumptions, trade-offs."
      />
      <button
        type="button"
        className="self-start rounded bg-primary px-3 py-1.5 text-sm font-medium text-on-primary"
        disabled={busy}
        onClick={() => void save()}
      >
        {busy ? "Saving…" : "Save prioritization"}
      </button>
    </div>
  );
}

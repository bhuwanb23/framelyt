import type { CanvasDocument } from "./connection.js";
import { tplConn, tplDoc, tplNode, tplSticky } from "./template-helpers.js";

/**
 * 3.6.7 flow-shaped templates: user journey, user flow, process
 * flow, decision tree. All pure builders returning validated
 * documents (schema validity is asserted in tests, and the API
 * re-validates on instantiation).
 */
export function buildUserJourney(): CanvasDocument {
  const stages: Array<[string, string]> = [
    ["uj-discover", "Discover"],
    ["uj-signup", "Sign up"],
    ["uj-onboard", "Onboard"],
    ["uj-value", "First value"],
    ["uj-adopt", "Adopt"],
    ["uj-advocate", "Advocate"],
  ];
  const elements = [
    ...stages.map(([id, label]) => tplNode(id, label, "PROCESS")),
    tplSticky("uj-note-1", "Emotion: curious", 40, 300, "#fef3c7"),
    tplSticky("uj-note-2", "Emotion: confident", 640, 300, "#dcfce7"),
  ];
  const connections = stages
    .slice(1)
    .map(([to], i) => tplConn(`uj-edge-${i + 1}`, stages[i]![0], to));
  return tplDoc(elements, connections, "LAYERED");
}

export function buildUserFlow(): CanvasDocument {
  const elements = [
    tplNode("uf-start", "Start", "START"),
    tplNode("uf-landing", "Landing page"),
    tplNode("uf-decision", "Account exists?", "DECISION"),
    tplNode("uf-home", "Home"),
    tplNode("uf-help", "Help / recovery"),
    tplNode("uf-end", "End", "END"),
  ];
  const connections = [
    tplConn("uf-e1", "uf-start", "uf-landing"),
    tplConn("uf-e2", "uf-landing", "uf-decision"),
    tplConn("uf-e3", "uf-decision", "uf-home", "Signed in"),
    tplConn("uf-e4", "uf-decision", "uf-help", "Forgot password"),
    tplConn("uf-e5", "uf-help", "uf-decision", "Recovered"),
    tplConn("uf-e6", "uf-home", "uf-end"),
  ];
  return tplDoc(elements, connections, "LAYERED");
}

export function buildProcessFlow(): CanvasDocument {
  const elements = [
    tplNode("pf-start", "Start", "START"),
    tplNode("pf-intake", "Intake request"),
    tplNode("pf-review", "Review", "DECISION"),
    tplNode("pf-approve", "Approve"),
    tplNode("pf-rework", "Rework"),
    tplNode("pf-end", "Published", "END"),
  ];
  const connections = [
    tplConn("pf-e1", "pf-start", "pf-intake"),
    tplConn("pf-e2", "pf-intake", "pf-review"),
    tplConn("pf-e3", "pf-review", "pf-approve", "Approved"),
    tplConn("pf-e4", "pf-review", "pf-rework", "Changes requested"),
    tplConn("pf-e5", "pf-rework", "pf-review", "Resubmit"),
    tplConn("pf-e6", "pf-approve", "pf-end"),
  ];
  return tplDoc(elements, connections, "LAYERED");
}

export function buildDecisionTree(): CanvasDocument {
  const elements = [
    tplNode("dt-root", "Goal met?", "DECISION"),
    tplNode("dt-ship", "Ship it", "TERMINAL"),
    tplNode("dt-diagnose", "Diagnose", "PROCESS"),
    tplNode("dt-data", "Data issue?", "DECISION"),
    tplNode("dt-fix", "Fix the pipeline", "PROCESS"),
    tplNode("dt-escalate", "Escalate to on-call", "PROCESS"),
    tplNode("dt-resolved", "Resolved?", "DECISION"),
  ];
  const connections = [
    tplConn("dt-e1", "dt-root", "dt-ship", "Yes"),
    tplConn("dt-e2", "dt-root", "dt-diagnose", "No"),
    tplConn("dt-e3", "dt-diagnose", "dt-data"),
    tplConn("dt-e4", "dt-data", "dt-fix", "Yes"),
    tplConn("dt-e5", "dt-data", "dt-escalate", "No"),
    tplConn("dt-e6", "dt-fix", "dt-resolved"),
    tplConn("dt-e7", "dt-escalate", "dt-resolved"),
  ];
  return tplDoc(elements, connections, "LAYERED");
}

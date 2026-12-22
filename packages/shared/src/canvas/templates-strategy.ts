import type { CanvasDocument } from "./connection.js";
import { tplConn, tplDoc, tplFrame, tplNode, tplSticky, tplText } from "./template-helpers.js";

/**
 * 3.6.7 strategy templates: opportunity solution tree, customer
 * experience map, mind map, impact–effort matrix.
 */
export function buildOpportunityTree(): CanvasDocument {
  const elements = [
    tplNode("ost-outcome", "Outcome: activation", "CUSTOM"),
    tplNode("ost-opp-friction", "Onboarding friction"),
    tplNode("ost-opp-value", "Value clarity"),
    tplNode("ost-sol-checklist", "Guided checklist"),
    tplNode("ost-sol-template", "Starter template"),
    tplNode("ost-sol-tour", "Product tour"),
    tplNode("ost-sol-proof", "Social proof"),
  ];
  const connections = [
    tplConn("ost-e1", "ost-outcome", "ost-opp-friction"),
    tplConn("ost-e2", "ost-outcome", "ost-opp-value"),
    tplConn("ost-e3", "ost-opp-friction", "ost-sol-checklist"),
    tplConn("ost-e4", "ost-opp-friction", "ost-sol-template"),
    tplConn("ost-e5", "ost-opp-value", "ost-sol-tour"),
    tplConn("ost-e6", "ost-opp-value", "ost-sol-proof"),
  ];
  return tplDoc(elements, connections, "LAYERED");
}

export function buildExperienceMap(): CanvasDocument {
  // Hand-placed rows: stages → actions beneath → emotion notes.
  const stages: Array<[string, string]> = [
    ["cem-aware", "Awareness"],
    ["cem-consider", "Consideration"],
    ["cem-purchase", "Purchase"],
    ["cem-onboard", "Onboarding"],
    ["cem-retain", "Retention"],
  ];
  const elements: ReturnType<typeof tplNode>[] = [];
  const connections: ReturnType<typeof tplConn>[] = [];
  stages.forEach(([id, label], i) => {
    const x = 40 + i * 300;
    elements.push(tplNode(id, label, "PROCESS", x, 80));
    elements.push(tplNode(`${id}-act`, `${label} actions`, "PROCESS", x, 280));
    connections.push(tplConn(`${id}-e`, id, `${id}-act`));
    if (i > 0) connections.push(tplConn(`cem-e${i}`, stages[i - 1]![0], id));
  });
  elements.push(tplSticky("cem-emo-1", "Emotion: intrigued", 40, 480, "#fef3c7"));
  elements.push(tplSticky("cem-emo-2", "Emotion: delighted", 940, 480, "#dcfce7"));
  elements.push(tplSticky("cem-emo-3", "Emotion: loyal", 1240, 480, "#dcfce7"));
  return tplDoc(elements, connections);
}

export function buildMindMap(): CanvasDocument {
  const branches: Array<[string, string, [string, string][]]> = [
    [
      "mm-users",
      "Users",
      [
        ["mm-u1", "New users"],
        ["mm-u2", "Power users"],
      ],
    ],
    [
      "mm-exp",
      "Experience",
      [
        ["mm-e1", "Onboarding"],
        ["mm-e2", "Collaboration"],
      ],
    ],
    [
      "mm-platform",
      "Platform",
      [
        ["mm-p1", "API"],
        ["mm-p2", "Integrations"],
      ],
    ],
    [
      "mm-growth",
      "Growth",
      [
        ["mm-g1", "Activation"],
        ["mm-g2", "Retention"],
      ],
    ],
    [
      "mm-quality",
      "Quality",
      [
        ["mm-q1", "Performance"],
        ["mm-q2", "Security"],
      ],
    ],
  ];
  const elements = [tplNode("mm-center", "Product vision", "CUSTOM")];
  const connections: ReturnType<typeof tplConn>[] = [];
  for (const [branchId, branchLabel, subs] of branches) {
    elements.push(tplNode(branchId, branchLabel));
    connections.push(tplConn(`${branchId}-e`, "mm-center", branchId));
    for (const [subId, subLabel] of subs) {
      elements.push(tplNode(subId, subLabel));
      connections.push(tplConn(`${subId}-e`, branchId, subId));
    }
  }
  return tplDoc(elements, connections, "RADIAL");
}

export function buildImpactEffortMatrix(): CanvasDocument {
  // Hand-placed quadrants inside a titled frame: effort increases
  // downwards, impact increases upwards (screen coords: y grows down).
  const elements = [
    tplFrame("iem-frame", "Impact–Effort Matrix", 40, 40, 720, 540),
    tplText("iem-axis-y", "Impact ↑", 56, 76, 12),
    tplText("iem-axis-x", "Effort →", 620, 552, 12),
    tplText("iem-q-quick", "Quick wins", 60, 96, 12),
    tplText("iem-q-major", "Major projects", 420, 96, 12),
    tplText("iem-q-fill", "Fill-ins", 60, 356, 12),
    tplText("iem-q-avoid", "Avoid", 420, 356, 12),
    tplNode("iem-onboarding", "Guided onboarding", "PROCESS", 90, 130),
    tplNode("iem-pricing", "Pricing page revamp", "PROCESS", 450, 130),
    tplNode("iem-mobile", "Mobile app", "PROCESS", 450, 380),
    tplNode("iem-rebrand", "Full rebrand", "PROCESS", 90, 400),
  ];
  return tplDoc(elements, []);
}

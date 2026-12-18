import type { CanvasDocument } from "./connection.js";
import { tplConn, tplDoc, tplNode, tplText } from "./template-helpers.js";

/**
 * 3.6.7 map/architecture templates: feature dependency map,
 * product architecture, stakeholder map, service blueprint.
 */
export function buildDependencyMap(): CanvasDocument {
  const elements = [
    tplNode("dm-data", "Data platform", "DATABASE"),
    tplNode("dm-auth", "Auth service"),
    tplNode("dm-billing", "Billing"),
    tplNode("dm-payments", "Payments"),
    tplNode("dm-notifications", "Notifications"),
    tplNode("dm-checkout", "Checkout"),
  ];
  const connections = [
    tplConn("dm-e1", "dm-data", "dm-auth"),
    tplConn("dm-e2", "dm-data", "dm-billing"),
    tplConn("dm-e3", "dm-auth", "dm-checkout"),
    tplConn("dm-e4", "dm-billing", "dm-payments"),
    tplConn("dm-e5", "dm-payments", "dm-checkout"),
    tplConn("dm-e6", "dm-data", "dm-notifications"),
    tplConn("dm-e7", "dm-auth", "dm-notifications"),
  ];
  return tplDoc(elements, connections, "LAYERED");
}

export function buildArchitecture(): CanvasDocument {
  const elements = [
    tplNode("pa-client", "Web client", "PROCESS"),
    tplNode("pa-gateway", "API gateway", "PROCESS"),
    tplNode("pa-auth", "Auth service"),
    tplNode("pa-billing", "Billing service"),
    tplNode("pa-core", "Core service"),
    tplNode("pa-db", "Postgres", "DATABASE"),
    tplNode("pa-cache", "Redis cache", "DATABASE"),
    tplNode("pa-queue", "Job queue", "DATABASE"),
  ];
  const connections = [
    tplConn("pa-e1", "pa-client", "pa-gateway"),
    tplConn("pa-e2", "pa-gateway", "pa-auth"),
    tplConn("pa-e3", "pa-gateway", "pa-billing"),
    tplConn("pa-e4", "pa-gateway", "pa-core"),
    tplConn("pa-e5", "pa-auth", "pa-db"),
    tplConn("pa-e6", "pa-billing", "pa-db"),
    tplConn("pa-e7", "pa-core", "pa-cache"),
    tplConn("pa-e8", "pa-core", "pa-queue"),
  ];
  return tplDoc(elements, connections, "LAYERED");
}

export function buildStakeholderMap(): CanvasDocument {
  const center = tplNode("sm-center", "Product team", "CUSTOM");
  const ring: Array<[string, string]> = [
    ["sm-users", "Users"],
    ["sm-engineering", "Engineering"],
    ["sm-leadership", "Leadership"],
    ["sm-support", "Support"],
    ["sm-partners", "Partners"],
    ["sm-regulators", "Regulators"],
  ];
  const elements = [center, ...ring.map(([id, label]) => tplNode(id, label))];
  const connections = ring.map(([id], i) => tplConn(`sm-e${i + 1}`, "sm-center", id));
  return tplDoc(elements, connections, "RADIAL");
}

export function buildServiceBlueprint(): CanvasDocument {
  // Hand-placed lanes: customer actions on top, then frontstage,
  // backstage, and support rows with vertical handoffs.
  const elements = [
    tplText("sb-lane-customer", "CUSTOMER ACTIONS", 40, 40, 12),
    tplText("sb-lane-front", "FRONTSTAGE", 40, 200, 12),
    tplText("sb-lane-back", "BACKSTAGE", 40, 360, 12),
    tplText("sb-lane-support", "SUPPORT SYSTEMS", 40, 520, 12),
    tplNode("sb-act-1", "Browse", "PROCESS", 240, 80),
    tplNode("sb-act-2", "Buy", "PROCESS", 540, 80),
    tplNode("sb-front-1", "Search results", "PROCESS", 240, 200),
    tplNode("sb-front-2", "Checkout", "PROCESS", 540, 200),
    tplNode("sb-back-1", "Catalog service", "PROCESS", 240, 360),
    tplNode("sb-back-2", "Payments service", "PROCESS", 540, 360),
    tplNode("sb-support", "CRM + email", "DATABASE", 390, 520),
  ];
  const connections = [
    tplConn("sb-e1", "sb-act-1", "sb-front-1"),
    tplConn("sb-e2", "sb-act-2", "sb-front-2"),
    tplConn("sb-e3", "sb-front-1", "sb-back-1"),
    tplConn("sb-e4", "sb-front-2", "sb-back-2"),
    tplConn("sb-e5", "sb-back-1", "sb-support"),
    tplConn("sb-e6", "sb-back-2", "sb-support"),
  ];
  return tplDoc(elements, connections);
}

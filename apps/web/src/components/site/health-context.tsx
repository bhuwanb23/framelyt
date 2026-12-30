"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useApiHealth, type ApiHealth } from "./use-api-health";

/**
 * Fix pass: ONE api-health fetch per page load, shared by the header pill,
 * landing telemetry, and every other consumer — states can never disagree.
 */
const ApiHealthContext = createContext<ApiHealth | null>(null);

export function ApiHealthProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const health = useApiHealth();
  return <ApiHealthContext.Provider value={health}>{children}</ApiHealthContext.Provider>;
}

export function useApiHealthContext(): ApiHealth {
  const ctx = useContext(ApiHealthContext);
  if (!ctx) {
    throw new Error("useApiHealthContext must be used within ApiHealthProvider");
  }
  return ctx;
}

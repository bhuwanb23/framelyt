"use client";

import { Badge } from "@/components/ui/badge";
import { useApiHealth } from "./use-api-health";

/** Live API status pill (prototype "Agents Ready" / "All systems operational", real data). */
export function StatusBadge({
  className,
  operationalLabel = "Operational",
}: {
  className?: string;
  operationalLabel?: string;
}): React.JSX.Element {
  const { state } = useApiHealth();
  if (state === "operational") {
    return (
      <Badge variant="success" role="status" className={className}>
        {operationalLabel}
      </Badge>
    );
  }
  if (state === "unreachable") {
    return (
      <Badge variant="error" role="status" className={className}>
        API unreachable
      </Badge>
    );
  }
  return (
    <Badge variant="neutral" role="status" className={className}>
      Checking…
    </Badge>
  );
}

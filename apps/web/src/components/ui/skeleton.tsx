import type { JSX } from "react";
import { cn } from "@/lib/utils";

// Wave 5 Skeleton primitive (doc 25): token pulse block for loading
// states (used by the public share pages; panel-level loading keeps its
// existing per-surface patterns).
export function Skeleton({ className }: { className?: string }): JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-lg bg-surface-container-high", className)}
    />
  );
}

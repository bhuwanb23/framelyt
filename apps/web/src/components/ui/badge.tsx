import { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// Wave 1 redesign Badge primitive (prototype status/badge style).
export type BadgeVariant = "success" | "neutral" | "error" | "warning";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  /** Render the small status dot before the label (default: true for success). */
  dot?: boolean;
}

const variantClasses: Record<BadgeVariant, string> = {
  success: "bg-success-container text-on-success-container",
  neutral: "bg-surface-container text-on-surface-variant",
  error: "bg-error-container text-on-error-container",
  warning: "bg-warning-container text-on-warning-container",
};

const dotClasses: Record<BadgeVariant, string> = {
  success: "bg-success",
  neutral: "bg-outline",
  error: "bg-error",
  warning: "bg-warning",
};

export function Badge({
  variant = "neutral",
  dot,
  className,
  children,
  ...props
}: BadgeProps): React.JSX.Element {
  const showDot = dot ?? variant === "success";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-label-sm",
        variantClasses[variant],
        className,
      )}
      {...props}
    >
      {showDot ? (
        <span className={cn("w-1.5 h-1.5 rounded-full", dotClasses[variant])} aria-hidden="true" />
      ) : null}
      {children}
    </span>
  );
}

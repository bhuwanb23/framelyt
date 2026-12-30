import { ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/utils";

// shadcn/ui-style Button (Wave 1 redesign: token-driven variants).
// Backward-compatible: default variant/size match the previous look,
// remapped to semantic tokens (bg-primary / text-on-primary).
export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "sm" | "default" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary shadow-sm hover:bg-primary-container disabled:opacity-60",
  secondary:
    "bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low disabled:opacity-60",
  ghost:
    "text-on-surface-variant hover:text-on-surface hover:bg-surface-container disabled:opacity-60",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-label-sm",
  default: "px-4 py-2 text-label-md",
  lg: "px-6 py-3 text-label-lg",
};

/** Class string for elements that link instead of submit (e.g. next/link anchors). */
export function buttonClassName(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "default",
  className?: string,
): string {
  return cn(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-label transition-colors duration-state-change ease-state-change",
    variantClasses[variant],
    sizeClasses[size],
    className,
  );
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, type = "button", variant = "primary", size = "default", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-label transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";
export { Button };

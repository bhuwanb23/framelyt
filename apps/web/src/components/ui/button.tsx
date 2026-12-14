import { ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/utils";

// shadcn/ui-style Button (Phase 1.3 UI foundation; full shadcn set grows per feature).
const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-neutral-700 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-300",
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";
export { Button };

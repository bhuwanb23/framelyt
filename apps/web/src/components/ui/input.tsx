import { InputHTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/utils";

// Wave 1 redesign Input primitive (prototype input-field style).
// Leading-icon padding is applied by callers via className (e.g. pl-10).
const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = "text", ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        "w-full rounded-md bg-surface-container-low border border-outline-variant px-3.5 py-2.5 text-body-md text-on-surface placeholder:text-on-surface-variant outline-none transition-colors duration-state-change focus:bg-surface-container-lowest focus:border-primary focus:ring-1 focus:ring-primary disabled:opacity-60",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";
export { Input };

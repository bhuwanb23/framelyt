import Link from "next/link";
import { cn } from "@/lib/utils";

/** Framelyt brand lockup (prototype header mark): F tile + wordmark. */
export function Brand({ className }: { className?: string }): React.JSX.Element {
  return (
    <Link href="/" className={cn("flex items-center gap-2", className)} aria-label="Framelyt home">
      <span
        className="flex h-8 w-8 items-center justify-center rounded-md bg-primary font-headline text-title-md text-on-primary"
        aria-hidden="true"
      >
        F
      </span>
      <span className="font-headline text-title-lg text-on-surface">Framelyt</span>
    </Link>
  );
}

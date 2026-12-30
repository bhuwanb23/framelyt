"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * 3.1.2: on the IDE project route the shell owns the full viewport.
 * The global header hides and the centered column goes full width there.
 * Every other page keeps the header and the readable width.
 */
export function IdeChrome({ children }: { children: ReactNode }): React.JSX.Element {
  const pathname = usePathname() ?? "";
  const isIdeRoute = /^\/workspace\/[^/]+\/projects\/[^/]+/.test(pathname);

  return (
    <div
      className={cn(
        "flex min-h-dvh flex-col",
        isIdeRoute &&
          "[&>header]:hidden [&>footer]:hidden [&>main]:mx-0 [&>main]:h-dvh [&>main]:max-w-none [&>main]:flex-1 [&>main]:px-0 [&>main]:py-0",
      )}
    >
      {children}
    </div>
  );
}

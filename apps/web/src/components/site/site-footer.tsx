"use client";

import { ThemeToggle } from "@/components/theme-toggle";

/**
 * Site footer (prototype landing footer): mono copyright + theme switch.
 * RouteShell renders it only on `/` (2027-01 shell unification) — app
 * pages use the global AppFrame shell, login/share pages are bare.
 */
export function SiteFooter(): React.JSX.Element {
  return (
    <footer>
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest px-6 py-4 shadow-sm">
          <span className="font-mono text-mono-sm text-on-surface-variant">
            © 2026 Framelyt Inc. All rights reserved.
          </span>
          <div id="theme" className="scroll-mt-6">
            <ThemeToggle />
          </div>
        </div>
      </div>
    </footer>
  );
}

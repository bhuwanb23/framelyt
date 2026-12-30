import { ThemeToggle } from "@/components/theme-toggle";

/**
 * Site footer (prototype landing footer): mono copyright + theme switch.
 * Direct <footer> child of the layout so IdeChrome hides it on IDE routes.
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

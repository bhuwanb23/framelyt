"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonClassName } from "@/components/ui/button";
import { Brand } from "./brand";
import { StatusBadge } from "./status-badge";

const NAV_LINKS: Array<{ href: string; label: string }> = [
  { href: "/workspace", label: "Workspace" },
  { href: "/settings", label: "Settings" },
  { href: "/login", label: "Login" },
  { href: "/#status", label: "Status" },
];

/**
 * Site header (prototype landing top bar card). On /login it renders the
 * prototype's slim brand + status row instead. Rendered by the root layout
 * as a direct <header> child so IdeChrome can hide it on IDE routes.
 */
export function SiteHeader(): React.JSX.Element | null {
  const pathname = usePathname() ?? "";

  // Workspace pages render their own shared AppFrame shell (Wave 2).
  if (pathname === "/workspace" || pathname.startsWith("/workspace/")) {
    return null;
  }

  if (pathname === "/login") {
    return (
      <header>
        <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between px-4 pt-4">
          <Brand />
          <StatusBadge operationalLabel="All systems operational" />
        </div>
      </header>
    );
  }

  return (
    <header>
      <div className="mx-auto w-full max-w-[1280px] px-4 pt-4">
        <div className="flex items-center justify-between gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest px-6 py-3.5 shadow-sm">
          <div className="flex items-center gap-8">
            <Brand />
            <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  className="font-label text-label-md text-on-surface-variant transition-colors duration-state-change ease-state-change hover:text-on-surface"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge className="hidden sm:inline-flex" />
            <Link href="/workspace" className={buttonClassName("primary", "default")}>
              Open Workspace
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}

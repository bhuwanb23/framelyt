"use client";

import Link from "next/link";
import { buttonClassName } from "@/components/ui/button";
import { useSession } from "@/lib/auth-client";
import { Brand } from "./brand";
import { StatusBadge } from "./status-badge";

/**
 * Site header (prototype landing top bar card). RouteShell renders it
 * only on `/` — app pages use the global AppFrame shell and login/share
 * pages are bare (2027-01 shell unification). Session-aware (broken-flow
 * fix): anonymous visitors get Login, signed-in users get Settings —
 * never both, never a dead "Login" for someone already in.
 */
const ANON_LINKS: Array<{ href: string; label: string }> = [
  { href: "/workspace", label: "Workspace" },
  { href: "/login", label: "Login" },
  { href: "/#status", label: "Status" },
];

const SIGNED_LINKS: Array<{ href: string; label: string }> = [
  { href: "/workspace", label: "Workspace" },
  { href: "/settings", label: "Settings" },
  { href: "/#status", label: "Status" },
];

export function SiteHeader(): React.JSX.Element {
  const { data } = useSession();
  const links = data?.user ? SIGNED_LINKS : ANON_LINKS;
  return (
    <header>
      <div className="mx-auto w-full max-w-[1280px] px-4 pt-4">
        <div className="flex items-center justify-between gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest px-6 py-3.5 shadow-sm">
          <div className="flex items-center gap-8">
            <Brand />
            <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
              {links.map((link) => (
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

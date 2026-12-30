import type { JSX } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { LandingHero } from "@/components/landing/landing-hero";
import { StatusBadge } from "@/components/site/status-badge";

/** Wave 1 redesign landing: prototype hero + directory, all links real routes. */
export default function HomePage(): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <LandingHero />

      <section className="grid grid-cols-1 gap-8 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 shadow-sm md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <span className="font-label text-label-sm uppercase text-on-surface-variant">
            Product
          </span>
          <div className="grid grid-cols-1 gap-2">
            <DirectoryTile href="/workspace" title="Workspace" />
            <DirectoryTile href="/settings" title="Settings" />
            <DirectoryTile href="/login" title="Login" />
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <span className="font-label text-label-sm uppercase text-on-surface-variant">System</span>
          <div className="grid grid-cols-1 gap-2">
            <DirectoryTile href="#status" title="API Health">
              <StatusBadge />
            </DirectoryTile>
            <DirectoryTile href="#theme" title="Theme">
              <span className="font-mono text-mono-sm text-on-surface-variant">
                System / Light / Dark
              </span>
            </DirectoryTile>
            <DirectoryTile href="/login" title="Session">
              <span className="font-mono text-mono-sm text-on-surface-variant">Sign in</span>
            </DirectoryTile>
          </div>
        </div>
      </section>
    </div>
  );
}

function DirectoryTile({
  href,
  title,
  children,
}: {
  href: string;
  title: string;
  children?: React.ReactNode;
}): JSX.Element {
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-3 rounded-lg bg-surface-container-low p-3 transition-colors duration-state-change ease-state-change hover:bg-secondary-container"
    >
      <span className="font-body text-title-md text-on-surface">{title}</span>
      {children ?? (
        <ArrowUpRight size={18} className="text-on-surface-variant" aria-hidden="true" />
      )}
    </Link>
  );
}

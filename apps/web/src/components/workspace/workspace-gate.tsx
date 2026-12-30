import type { JSX } from "react";
import Link from "next/link";
import { Lock, SearchX } from "lucide-react";
import { buttonClassName } from "@/components/ui/button";

/**
 * Fix pass: route gate blocks for workspace pages, modeled on the IDE
 * project-route gate (401 -> sign-in block, 404 -> not-found block).
 */
export function WorkspaceGate({ variant }: { variant: "signin" | "notfound" }): JSX.Element {
  const isSignin = variant === "signin";
  const Icon = isSignin ? Lock : SearchX;
  return (
    <section className="mx-auto flex w-full max-w-md flex-col items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm">
      <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-secondary-container text-on-secondary-container">
        <Icon size={22} aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h1 className="font-headline text-headline-md text-on-surface">
          {isSignin ? "Sign in required" : "Workspace not found"}
        </h1>
        <p className="font-body text-body-md text-on-surface-variant">
          {isSignin
            ? "You need to sign in before opening a workspace."
            : "This workspace doesn't exist or you don't have access to it."}
        </p>
      </div>
      <Link
        href={isSignin ? "/login" : "/workspace"}
        className={buttonClassName("primary", "default")}
      >
        {isSignin ? "Sign in" : "Back to workspaces"}
      </Link>
    </section>
  );
}

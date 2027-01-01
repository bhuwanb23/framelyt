"use client";

import { useEffect, type JSX } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, SearchX } from "lucide-react";
import { buttonClassName } from "@/components/ui/button";

/**
 * Route gate blocks for workspace pages, modeled on the IDE
 * project-route gate (401 -> sign-in redirect, 404 -> not-found block).
 * Wave 6: the signin variant is now a redirect backstop — the edge
 * middleware normally bounces anonymous users to /login before these
 * pages render, so this only fires for expired/forged cookies whose
 * API calls 401. It sends the user to /login with a callbackUrl of the
 * current path instead of stranding a sign-in block at the URL.
 */
export function SignInRedirect(): JSX.Element {
  const router = useRouter();
  useEffect(() => {
    const callbackUrl = `${window.location.pathname}${window.location.search}`;
    router.replace(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  }, [router]);
  return (
    <section className="mx-auto flex w-full max-w-md flex-col items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm">
      <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-secondary-container text-on-secondary-container">
        <Lock size={22} aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h1 className="font-headline text-headline-md text-on-surface">Sign in required</h1>
        <p className="font-body text-body-md text-on-surface-variant">Redirecting to sign in…</p>
      </div>
    </section>
  );
}

export function WorkspaceGate({ variant }: { variant: "signin" | "notfound" }): JSX.Element {
  if (variant === "signin") {
    return <SignInRedirect />;
  }
  return (
    <section className="mx-auto flex w-full max-w-md flex-col items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm">
      <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-secondary-container text-on-secondary-container">
        <SearchX size={22} aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h1 className="font-headline text-headline-md text-on-surface">Workspace not found</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          This workspace doesn&apos;t exist or you don&apos;t have access to it.
        </p>
      </div>
      <Link href="/workspace" className={buttonClassName("primary", "default")}>
        Back to workspaces
      </Link>
    </section>
  );
}

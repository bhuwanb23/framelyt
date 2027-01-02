"use client";

import { Suspense, useEffect, useState, type FormEvent, type JSX } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import { signIn, signUp, useSession } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Phase 1.7 auth logic (unchanged); Wave 1 redesign restyles to the
// prototype floating auth card (prototype_ui/html/login.html).
// Wave 6: post-auth destination honors a validated ?callbackUrl=
// (set by the edge middleware gate) and falls back to /workspace.
function resolveCallbackUrl(raw: string | null): string {
  if (!raw) return "/workspace";
  if (
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw === "/login" ||
    raw.startsWith("/login?") ||
    raw.startsWith("/login#")
  ) {
    return "/workspace";
  }
  return raw;
}

function LoginInner(): JSX.Element {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = resolveCallbackUrl(searchParams.get("callbackUrl"));
  const { data: session } = useSession();

  // Already-signed-in visitors bounce to the callback target (or /workspace).
  useEffect(() => {
    if (session?.user) router.replace(callbackUrl);
  }, [session, router, callbackUrl]);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result =
        mode === "signin"
          ? await signIn.email({ email, password })
          : await signUp.email({ name: name || email.split("@")[0] || "User", email, password });
      if (result.error) {
        setError(result.error.message ?? "Authentication failed");
        return;
      }
      router.push(callbackUrl);
      router.refresh();
    } catch {
      setError("Can't reach Framelyt right now. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (session?.user) {
    return (
      <p
        role="status"
        className="flex flex-1 items-center justify-center py-16 text-center font-body text-body-md text-on-surface-variant"
      >
        Redirecting…
      </p>
    );
  }

  return (
    <div className="relative flex flex-1 flex-col items-center">
      <div
        className="pointer-events-none absolute top-1/2 left-1/2 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-blush opacity-80 blur-3xl"
        aria-hidden="true"
      />
      <div className="relative z-10 flex w-full flex-1 items-center justify-center py-8">
        <section className="flex w-full max-w-md flex-col gap-6 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 shadow-lg">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <h1 className="font-headline text-headline-lg text-on-surface">
                {mode === "signin" ? "Login" : "Create account"}
              </h1>
              <p className="text-pretty font-body text-body-md text-on-surface-variant">
                {mode === "signin"
                  ? "Authenticate to access your Framelyt workspaces and projects."
                  : "Create your Framelyt account to get started."}
              </p>
            </div>
            <div
              aria-hidden="true"
              className="h-12 w-12 shrink-0 rounded-lg border border-outline-variant"
              style={{
                background:
                  "radial-gradient(circle at 35% 30%, #f6b7b4 0%, #82514f 52%, #211a1a 100%)",
              }}
            />
          </div>

          <form onSubmit={submit} className="flex flex-col gap-4">
            {mode === "signup" ? (
              <div className="flex w-full flex-col gap-1.5">
                <label htmlFor="login-name" className="font-label text-label-md text-on-surface">
                  Name
                </label>
                <span className="relative flex items-center">
                  <User
                    size={18}
                    className="pointer-events-none absolute left-3.5 text-on-surface-variant"
                    aria-hidden="true"
                  />
                  <Input
                    id="login-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="pl-10"
                    autoComplete="name"
                    placeholder="Your name"
                  />
                </span>
              </div>
            ) : null}

            <div className="flex w-full flex-col gap-1.5">
              <label htmlFor="login-email" className="font-label text-label-md text-on-surface">
                Email
              </label>
              <span className="relative flex items-center">
                <Mail
                  size={18}
                  className="pointer-events-none absolute left-3.5 text-on-surface-variant"
                  aria-hidden="true"
                />
                <Input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-10"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="name@framelyt.io"
                />
              </span>
            </div>

            <div className="flex w-full flex-col gap-1.5">
              <label htmlFor="login-password" className="font-label text-label-md text-on-surface">
                Password
              </label>
              <span className="relative flex items-center">
                <Lock
                  size={18}
                  className="pointer-events-none absolute left-3.5 text-on-surface-variant"
                  aria-hidden="true"
                />
                <Input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-10 pl-10"
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                />
                <button
                  type="button"
                  aria-label="Toggle visibility"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 text-on-surface-variant transition-colors duration-state-change ease-state-change hover:text-on-surface"
                >
                  {showPassword ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </span>
            </div>

            {error ? (
              <p role="alert" className="font-body text-body-sm text-error">
                {error}
              </p>
            ) : null}

            <Button type="submit" size="lg" disabled={busy} className="mt-1 w-full">
              {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
              <ArrowRight size={18} aria-hidden="true" />
            </Button>
          </form>

          <div className="flex items-center justify-between border-t border-outline-variant pt-4">
            <span className="font-body text-body-sm text-on-surface-variant">
              {mode === "signin" ? "New here?" : "Already have an account?"}
            </span>
            <button
              type="button"
              className="font-label text-label-md text-on-surface transition-colors duration-state-change ease-state-change hover:text-secondary"
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setError("");
              }}
            >
              {mode === "signin" ? "Create an account" : "Login"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function LoginPage(): JSX.Element {
  return (
    <Suspense
      fallback={
        <p
          role="status"
          className="flex flex-1 items-center justify-center py-16 text-center font-body text-body-md text-on-surface-variant"
        >
          Loading…
        </p>
      }
    >
      <LoginInner />
    </Suspense>
  );
}

"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, ArrowRight, Lock, Mail, User } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("allison@framelyt.ai");
  const [password, setPassword] = useState("framelyt2026");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode,
          name,
          email,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        setLoading(false);
        return;
      }
      router.push("/workspace");
    } catch {
      setError("Network error while signing in");
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "demo" }),
      });
      if (res.ok) {
        router.push("/workspace");
      } else {
        setError("Demo account unavailable");
        setLoading(false);
      }
    } catch {
      setError("Network error");
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-[calc(100dvh-3.5rem)] items-center justify-center px-6 py-12">
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-35 dark:opacity-15"
        style={{ backgroundImage: "url('/images/clouds-horizon.jpg')" }}
      />
      <div className="float-card relative z-10 w-full max-w-md rounded-3xl p-8">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 h-16 w-16 overflow-hidden rounded-full border border-zinc-200 shadow-sm">
            <img
              src="/images/agent-orb.png"
              alt="Framelyt Companion"
              className="h-full w-full object-cover"
            />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {mode === "login" ? "Sign in to Framelyt" : "Create your workspace account"}
          </h1>
          <p className="mt-1 text-xs text-zinc-500">
            Access your Product Brain, studios, and autonomous agents.
          </p>
        </div>

        {/* Toggle */}
        <div
          className="mt-6 grid grid-cols-2 rounded-xl p-1 text-xs font-semibold"
          style={{ backgroundColor: "var(--bg-subtle)" }}
        >
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`rounded-lg py-2 transition ${
              mode === "login"
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-white"
                : "text-zinc-500"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode("signup")}
            className={`rounded-lg py-2 transition ${
              mode === "signup"
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-white"
                : "text-zinc-500"
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {mode === "signup" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Full Name
              </label>
              <div
                className="flex items-center gap-2 rounded-xl border px-3 py-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <User className="h-4 w-4 text-zinc-400" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Allison Lipshutz"
                  className="w-full bg-transparent text-sm outline-none"
                  required
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Work Email
            </label>
            <div
              className="flex items-center gap-2 rounded-xl border px-3 py-2"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <Mail className="h-4 w-4 text-zinc-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full bg-transparent text-sm outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Password
            </label>
            <div
              className="flex items-center gap-2 rounded-xl border px-3 py-2"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <Lock className="h-4 w-4 text-zinc-400" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-transparent text-sm outline-none"
                required
              />
            </div>
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
          >
            {loading
              ? "Authenticating..."
              : mode === "login"
                ? "Sign In to Workspace"
                : "Create Account"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-5 border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
          <button
            type="button"
            onClick={handleDemo}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition hover:bg-zinc-50 dark:hover:bg-zinc-800"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
            One-Click Demo: Continue as Allison Lipshutz
          </button>
        </div>
      </div>
    </main>
  );
}

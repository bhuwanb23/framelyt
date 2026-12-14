"use client";

import { useState, type FormEvent, type JSX } from "react";
import { useRouter } from "next/navigation";
import { signIn, signUp } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

// Phase 1.7: email/password sign-in and registration.
export default function LoginPage(): JSX.Element {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      router.push("/workspace");
      router.refresh();
    } catch {
      setError("Could not reach the API. Start it with: pnpm --filter @onesource/api dev");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mx-auto max-w-sm">
      <h1 className="text-2xl font-semibold">{mode === "signin" ? "Login" : "Create account"}</h1>
      <form onSubmit={submit} className="mt-4 space-y-3">
        {mode === "signup" ? (
          <label className="block text-sm">
            Name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded border px-3 py-2"
              autoComplete="name"
            />
          </label>
        ) : null}
        <label className="block text-sm">
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border px-3 py-2"
            autoComplete="email"
          />
        </label>
        <label className="block text-sm">
          Password
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border px-3 py-2"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
          />
        </label>
        {error ? (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Please wait…" : mode === "signin" ? "Login" : "Create account"}
        </Button>
      </form>
      <button
        type="button"
        className="mt-3 text-sm underline"
        onClick={() => {
          setMode(mode === "signin" ? "signup" : "signin");
          setError("");
        }}
      >
        {mode === "signin" ? "New here? Create an account" : "Already have an account? Login"}
      </button>
    </section>
  );
}

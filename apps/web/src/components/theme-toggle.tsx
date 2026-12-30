"use client";

import { useCallback, useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

/** Wave 1 redesign: 3-way System/Light/Dark segmented switch (prototype footer). */
export type ThemeMode = "system" | "light" | "dark";

const STORAGE_KEY = "framelyt-theme";

const OPTIONS: Array<{ mode: ThemeMode; label: string; Icon: typeof Sun }> = [
  { mode: "system", label: "System theme", Icon: Monitor },
  { mode: "light", label: "Light theme", Icon: Sun },
  { mode: "dark", label: "Dark theme", Icon: Moon },
];

function parseStored(raw: string | null): ThemeMode {
  // Legacy values were exactly "light" | "dark"; anything else falls back to system.
  return raw === "light" || raw === "dark" || raw === "system" ? raw : "system";
}

function applyMode(mode: ThemeMode): void {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = mode === "system" ? prefersDark : mode === "dark";
  document.documentElement.classList.toggle("dark", dark);
}

export function ThemeToggle(): React.JSX.Element {
  const [mode, setMode] = useState<ThemeMode>("system");

  useEffect(() => {
    const stored = parseStored(window.localStorage.getItem(STORAGE_KEY));
    setMode(stored);
    applyMode(stored);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (): void => {
      if (parseStored(window.localStorage.getItem(STORAGE_KEY)) === "system") {
        applyMode("system");
      }
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const select = useCallback((next: ThemeMode): void => {
    setMode(next);
    window.localStorage.setItem(STORAGE_KEY, next);
    applyMode(next);
  }, []);

  return (
    <div
      role="group"
      aria-label="Theme"
      className="inline-flex items-center gap-1 rounded-full border border-outline-variant bg-surface-container p-1"
    >
      {OPTIONS.map(({ mode: optionMode, label, Icon }) => (
        <button
          key={optionMode}
          type="button"
          aria-label={label}
          aria-pressed={mode === optionMode}
          onClick={() => select(optionMode)}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-full transition-colors duration-state-change ease-state-change",
            mode === optionMode
              ? "bg-primary text-on-primary shadow-sm"
              : "text-on-surface-variant hover:text-on-surface",
          )}
        >
          <Icon size={16} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

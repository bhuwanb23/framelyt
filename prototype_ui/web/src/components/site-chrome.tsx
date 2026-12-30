"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Moon, Sun, Sparkles, ArrowUpRight } from "lucide-react";

interface ThemeContextValue {
  theme: "light" | "dark";
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function SiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const saved = window.localStorage.getItem("framelyt_theme");
    if (saved === "dark") {
      setTheme("dark");
      document.documentElement.classList.add("dark");
    }
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      window.localStorage.setItem("framelyt_theme", next);
      if (next === "dark") {
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
      }
      return next;
    });
  };

  // Hide site header on the full-viewport IDE route and public share preview
  const isIdeRoute =
    /^\/workspace\/[^/]+\/projects\/[^/]+/.test(pathname) || pathname.startsWith("/share/");

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {!isIdeRoute && (
        <header
          className="sticky top-0 z-40 border-b backdrop-blur-md"
          style={{
            backgroundColor: "color-mix(in srgb, var(--bg-surface) 88%, transparent)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
            <div className="flex items-center gap-8">
              <Link href="/" className="flex items-center gap-2.5 group">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-zinc-900 to-zinc-700 text-white shadow-sm dark:from-rose-300 dark:to-indigo-300 dark:text-zinc-950">
                  <Sparkles className="h-4 w-4" />
                </div>
                <span className="text-[15px] font-semibold tracking-tight">Framelyt</span>
                <span
                  className="hidden rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500 sm:inline-block"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  Product IDE
                </span>
              </Link>

              <nav className="flex items-center gap-1 text-sm font-medium">
                <Link
                  href="/workspace"
                  className={`rounded-lg px-3 py-1.5 transition-colors ${
                    pathname.startsWith("/workspace")
                      ? "bg-rose-50 text-zinc-900 dark:bg-zinc-800 dark:text-white"
                      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/60"
                  }`}
                >
                  Workspace
                </Link>
                <Link
                  href="/settings"
                  className={`rounded-lg px-3 py-1.5 transition-colors ${
                    pathname === "/settings"
                      ? "bg-rose-50 text-zinc-900 dark:bg-zinc-800 dark:text-white"
                      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/60"
                  }`}
                >
                  Settings
                </Link>
                <Link
                  href="/login"
                  className={`rounded-lg px-3 py-1.5 transition-colors ${
                    pathname === "/login"
                      ? "bg-rose-50 text-zinc-900 dark:bg-zinc-800 dark:text-white"
                      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/60"
                  }`}
                >
                  Login
                </Link>
              </nav>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="flex h-8 w-8 items-center justify-center rounded-xl border transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                {theme === "light" ? (
                  <Moon className="h-4 w-4 text-zinc-600" />
                ) : (
                  <Sun className="h-4 w-4 text-amber-300" />
                )}
              </button>
              <Link
                href="/workspace/1/projects/1"
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                Open IDE
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </header>
      )}
      {children}
    </ThemeContext.Provider>
  );
}

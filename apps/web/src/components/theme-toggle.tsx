"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** Light/dark theme switch. Persists the choice and toggles the `dark` class on <html>. */
export function ThemeToggle(): React.JSX.Element {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const saved = window.localStorage.getItem("onesource-theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const initial = saved ? saved === "dark" : prefersDark;
    setDark(initial);
    document.documentElement.classList.toggle("dark", initial);
  }, []);
  const toggle = (): void => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("onesource-theme", next ? "dark" : "light");
  };
  return (
    <Button onClick={toggle} aria-label="Toggle theme">
      {dark ? "Switch to light" : "Switch to dark"}
    </Button>
  );
}

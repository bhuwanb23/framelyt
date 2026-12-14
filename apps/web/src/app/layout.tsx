import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "./globals.css";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = {
  title: "OneSource PM",
  description: "AI-Native Product Development IDE",
};

export default function RootLayout({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <header className="flex items-center justify-between border-b px-6 py-3">
          <nav className="flex gap-4 text-sm font-medium">
            <Link href="/">OneSource</Link>
            <Link href="/workspace">Workspace</Link>
            <Link href="/settings">Settings</Link>
            <Link href="/login">Login</Link>
          </nav>
          <ThemeToggle />
        </header>
        <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "./globals.css";
import { ThemeToggle } from "@/components/theme-toggle";
import { IdeChrome } from "@/components/ide/shell/ide-chrome";

export const metadata: Metadata = {
  title: "Framelyt PM",
  description: "AI-Native Product Development IDE",
};

/**
 * 3.1.2: the IDE route owns the full viewport (h-dvh, no page scroll).
 * Every other page keeps the global header and a readable centered width.
 */
export default function RootLayout({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <IdeChrome>
          <header className="flex items-center justify-between border-b px-6 py-3">
            <nav className="flex gap-4 text-sm font-medium">
              <Link href="/">Framelyt</Link>
              <Link href="/workspace">Workspace</Link>
              <Link href="/settings">Settings</Link>
              <Link href="/login">Login</Link>
            </nav>
            <ThemeToggle />
          </header>
          <main className="mx-auto w-full max-w-5xl px-6 py-8">{children}</main>
        </IdeChrome>
      </body>
    </html>
  );
}

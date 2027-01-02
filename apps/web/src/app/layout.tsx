import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Instrument_Sans, Red_Hat_Mono, Red_Hat_Text } from "next/font/google";
import "./globals.css";
import { ApiHealthProvider } from "@/components/site/health-context";
import { RouteShell } from "@/components/site/route-shell";

// Wave 1 redesign fonts (self-hosted via next/font; variables consumed by
// tailwind.config.ts fontFamily + globals.css body rule).
const redHatText = Red_Hat_Text({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-red-hat",
  display: "swap",
});
const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-instrument",
  display: "swap",
});
const redHatMono = Red_Hat_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-red-hat-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Framelyt",
  description: "AI-Native Product Development IDE",
};

/**
 * Global shell map (2027-01 unification): RouteShell decides chrome by
 * route — site header/footer only on `/`, the shared AppFrame fills the
 * viewport on workspace/settings routes, the IDE route stays immersive,
 * and login/share pages are bare. No CSS hiding.
 */
export default function RootLayout({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${redHatText.variable} ${instrumentSans.variable} ${redHatMono.variable}`}
    >
      <head>
        {/* Anti-FOUC theme init: applies the saved/system theme before first
            paint on every route (workspace pages render no ThemeToggle). */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('framelyt-theme');var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();",
          }}
        />
      </head>
      <body>
        <ApiHealthProvider>
          <RouteShell>{children}</RouteShell>
        </ApiHealthProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Instrument_Sans, Red_Hat_Mono, Red_Hat_Text } from "next/font/google";
import "./globals.css";
import { IdeChrome } from "@/components/ide/shell/ide-chrome";
import { ApiHealthProvider } from "@/components/site/health-context";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";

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
 * 3.1.2: the IDE route owns the full viewport (h-dvh, no page scroll) — the
 * header/footer hide there via IdeChrome. Every other page gets the Wave 1
 * site shell (prototype header card + footer) at a 1280px content width.
 * Header/main/footer stay direct children of IdeChrome for its selectors.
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
          <IdeChrome>
            <SiteHeader />
            <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6">{children}</main>
            <SiteFooter />
          </IdeChrome>
        </ApiHealthProvider>
      </body>
    </html>
  );
}

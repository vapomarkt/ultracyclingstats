import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { getLiveHubData, getPreferences, getWatchlist } from "@/db/queries";
import { AppProvider } from "@/components/providers/AppContext";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "UltraCyclingStats — Radsport-Statistiken, TV-Guide & Live-Center",
    template: "%s · UltraCyclingStats",
  },
  description:
    "Werbefreie Radsport-Datenbank für Straße & Cyclocross: Rennkalender, Ergebnisse, internationaler TV- & Streaming-Guide, UCI-Rankings, Fahrerprofile und Live-Center.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const preferences = getPreferences();
  const watchlist = getWatchlist();
  const liveHub = getLiveHubData();
  const initialDarkClass = preferences.theme === "dark" ? "dark" : "";

  // Tiny inline theme resolver for 'system' preference to avoid flash of wrong theme
  const themeInitScript = `(function(){try{var p=${JSON.stringify(preferences.theme)};var s=localStorage.getItem('ucs_theme');var m=p==='system'?(s||'system'):p;var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

  return (
    <html
      lang={preferences.language}
      className={`${initialDarkClass} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="flex min-h-full flex-col bg-canvas text-ink">
        <AppProvider
          initialPreferences={preferences}
          initialWatchlist={watchlist}
          initialLiveCount={liveHub.counts.live}
        >
          <Header />
          <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-4 sm:px-5 sm:py-5">
            {children}
          </main>
          <Footer />
        </AppProvider>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { cache } from "react";
import { AppProvider } from "../components/App";
import { getAppConfig } from "../lib/config";
import { DEFAULT_PUBLIC_CONFIG, buildThemeCssVars, THEME_CSS_KEYS } from "../lib/config-shared";
import "./fonts.css";
import "./globals.css";
import "./extras.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  title: "UnLost — ABV-IIITM Lost & Found · Team Kinetix",
  description:
    "A private way to return belongings across batches and hostels at ABV-IIITM Gwalior. Search in your own words, claim with a hidden clue, collect with a single-use code.",
};

const ADMIN_THEME_RESET_SCRIPT = `if(location.pathname.startsWith("/admin")){var r=document.documentElement;r.removeAttribute("data-theme");${JSON.stringify(THEME_CSS_KEYS)}.forEach(function(k){r.style.removeProperty(k);});}`;

const loadInitialConfig = cache(() => getAppConfig().catch(() => DEFAULT_PUBLIC_CONFIG));

export async function generateViewport(): Promise<Viewport> {
  const cfg = await loadInitialConfig();
  const { theme } = buildThemeCssVars(cfg.settings.theme, cfg.settings.accentOverride);
  return {
    themeColor: theme.ink,
    width: "device-width",
    initialScale: 1,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialConfig = await loadInitialConfig();
  const { theme, vars } = buildThemeCssVars(
    initialConfig.settings.theme,
    initialConfig.settings.accentOverride
  );
  return (
    <html
      lang="en"
      data-theme={theme.id}
      style={vars as unknown as CSSProperties}
      suppressHydrationWarning
    >
      <head>
        <meta name="google-site-verification" content="99w0HZFetCle9N7qt_lg0GzP9ZE7JL-C4vtUoioDDtI" />
        <script dangerouslySetInnerHTML={{ __html: ADMIN_THEME_RESET_SCRIPT }} />
        <link rel="preload" as="font" type="font/woff2" href="/fonts/big-shoulders-display-latin.woff2" crossOrigin="anonymous" />
        <link rel="preload" as="font" type="font/woff2" href="/fonts/geist-latin.woff2" crossOrigin="anonymous" />
      </head>
      <body><AppProvider initialConfig={initialConfig}>{children}</AppProvider></body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { AppProvider } from "../components/App";
import "./fonts.css";
import "./globals.css";
import "./extras.css";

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

export const viewport: Viewport = {
  themeColor: "#061014",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <meta name="google-site-verification" content="99w0HZFetCle9N7qt_lg0GzP9ZE7JL-C4vtUoioDDtI" />
        <link rel="preload" as="font" type="font/woff2" href="/fonts/big-shoulders-display-latin.woff2" crossOrigin="anonymous" />
        <link rel="preload" as="font" type="font/woff2" href="/fonts/geist-latin.woff2" crossOrigin="anonymous" />
      </head>
      <body><AppProvider>{children}</AppProvider></body>
    </html>
  );
}

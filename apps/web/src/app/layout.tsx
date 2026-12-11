import type { Metadata, Viewport } from "next";
import { Archivo, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { env } from "@/env";
import "./globals.css";

// Archivo is variable on weight and width: wide for stamps and display, narrow for tags and dense cells.
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

// Every page is rendered per request: the Content-Security-Policy carries a fresh nonce (src/proxy.ts), and a
// prerendered page could not have it on its scripts.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: new URL(env.APP_URL),
  title: {
    default: "DRIFT — API contract compatibility gate",
    template: "%s · DRIFT",
  },
  description:
    "DRIFT compares the old and new OpenAPI contract of a REST API in CI, and blocks the merge only when it can show a request or response that breaks.",
};

export const viewport: Viewport = {
  themeColor: "#e8ebe8",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}

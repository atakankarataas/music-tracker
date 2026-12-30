import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";

import { AppShell } from "@/components/app-shell";
import { parseTheme, THEME_COOKIE } from "@/lib/themes";

import "./globals.css";

// Windows and macOS have Tahoma and iPhones have Verdana. Android has neither, so
// this small stand-in is listed after them and is only fetched where needed.
const fallback = localFont({
  src: [
    { path: "./fonts/tahoma-fallback.woff2", weight: "400" },
    { path: "./fonts/tahoma-fallback-bold.woff2", weight: "700" },
  ],
  adjustFontFallback: false,
  display: "swap",
  preload: false,
  variable: "--font-fallback",
});

// The green digits on the player and the big counter.
const lcd = localFont({ src: "./fonts/vt323.woff2", weight: "400", display: "swap", variable: "--font-lcd" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://127.0.0.1:3000"),
  title: { default: "atakan.fm", template: "%s · atakan.fm" },
  description: "A private record of a life in music.",
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#245edb",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html className={`${fallback.variable} ${lcd.variable}`} data-theme={theme} lang="en">
      <body>
        <AppShell theme={theme}>{children}</AppShell>
      </body>
    </html>
  );
}

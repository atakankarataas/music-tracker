"use client";

import { usePathname } from "next/navigation";

import { DataFreshness } from "@/components/data-freshness";
import { NowPlaying } from "@/components/now-playing";
import { SearchShortcut } from "@/components/search-shortcut";
import { DesktopIcons, Taskbar } from "@/components/taskbar";
import { XpIcon } from "@/components/xp-icon";
import type { Theme } from "@/lib/themes";

/** An original hillside, coloured by the chosen theme. */
function Wallpaper() {
  return (
    <svg aria-hidden="true" className="wallpaper" preserveAspectRatio="xMidYMax slice" viewBox="0 0 1600 900">
      <defs>
        <linearGradient id="sky" x2="0" y2="1"><stop className="sky-top" /><stop className="sky-low" offset="1" /></linearGradient>
        <linearGradient id="hill" x1=".2" x2=".5" y2="1"><stop className="hill-top" /><stop className="hill-low" offset="1" /></linearGradient>
        <radialGradient id="puff"><stop stopColor="#fff" stopOpacity=".85" /><stop offset=".5" stopColor="#fff" stopOpacity=".4" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <path d="M0 0h1600v900H0z" fill="url(#sky)" />
      <g className="clouds" fill="url(#puff)">
        <ellipse cx="330" cy="200" rx="300" ry="62" /><ellipse cx="450" cy="160" rx="170" ry="60" /><ellipse cx="1160" cy="130" rx="330" ry="56" /><ellipse cx="1300" cy="95" rx="190" ry="60" /><ellipse cx="820" cy="350" rx="380" ry="44" /><ellipse cx="1480" cy="390" rx="260" ry="46" />
      </g>
      <path className="hill-back" d="M0 640c260-90 520-110 800-40s560 20 800-70v370H0z" />
      <path d="M0 790c340-190 700-250 1060-160 230 57 400 70 540 30v240H0z" fill="url(#hill)" />
    </svg>
  );
}

export function AppShell({ children, theme }: { children: React.ReactNode; theme: Theme }) {
  const pathname = usePathname();

  if (pathname === "/login" || pathname?.startsWith("/login/")) {
    return <>{children}</>;
  }

  return (
    <div className="desktop">
      <Wallpaper />
      <DataFreshness />
      <SearchShortcut />
      <DesktopIcons />
      <main className="workspace">
        {children}
        <details className="help-note">
          <summary><XpIcon name="help" size={16} /> How plays are counted</summary>
          <p>Every page uses the same rules. Known listens of 30 seconds or less and known private sessions are excluded. So are songs restarted within 30 seconds and marked Spotify Mix previews. Artist plays give the first catalogue artist 1 and other credited artists 0.35, then round the displayed total. Sorting uses the unrounded total. This is an estimate: Spotify gives primary artists more credit but does not publish its coefficients or billing roles. API history has no listening duration; Taste Profile exclusions are unavailable. Exact Spotify totals cannot be reproduced from these exports and APIs. <a href="https://newsroom.spotify.com/2025-12-05/wrapped-methodology-explained/" target="_blank" rel="noreferrer">Spotify’s methodology ↗</a></p>
        </details>
      </main>
      <NowPlaying />
      <Taskbar theme={theme} />
    </div>
  );
}

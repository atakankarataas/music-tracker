"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { BrandMark } from "@/components/brand-mark";
import { NavLinks, PAGES } from "@/components/nav-links";
import { useRecycleBin } from "@/components/window";
import { XpIcon } from "@/components/xp-icon";
import { THEME_COOKIE, THEMES, type Theme } from "@/lib/themes";

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Istanbul" });

function everySecond(tick: () => void) {
  const timer = window.setInterval(tick, 1000);
  return () => window.clearInterval(timer);
}

function TrayClock() {
  const now = useSyncExternalStore(everySecond, () => time.format(new Date()), () => "");
  return <time suppressHydrationWarning title={now ? `${day.format(new Date())}, Istanbul` : undefined}>{now}</time>;
}

function saveTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
}

export function DesktopIcons() {
  const { count, restore } = useRecycleBin();
  return (
    <NavLinks className="desktop-icons" label="Desktop" size={40}>
      <button disabled={!count} onClick={restore} title={count ? "Bring closed windows back" : "Closed windows land here"} type="button">
        <XpIcon name="bin" size={40} />
        <span>Recycle Bin{count ? ` (${count})` : ""}</span>
      </button>
    </NavLinks>
  );
}

export function Taskbar({ theme: saved }: { theme: Theme }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(saved);
  const { count, restore } = useRecycleBin();
  const root = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      start.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const close = () => setOpen(false);
  return (
    <footer className="taskbar">
      <div className="start" ref={root}>
        <button aria-controls="start-menu" aria-expanded={open} className="start-button" onClick={() => setOpen(!open)} ref={start} type="button">
          <BrandMark size={20} /><span>start</span>
        </button>
        {open ? (
          <div className="start-menu" id="start-menu">
            <div className="start-user"><span><XpIcon name="artist" size={36} /></span><strong>Atakan</strong></div>
            <div className="start-columns">
              <nav aria-label="Start menu">
                {PAGES.map((page) => (
                  <Link href={page.href} key={page.href} onClick={close} prefetch={false}>
                    <XpIcon name={page.icon} size={30} />
                    <span><strong>{page.label}</strong><small>{page.hint}</small></span>
                  </Link>
                ))}
              </nav>
              <div>
                <Link href="/sync" onClick={close} prefetch={false}><XpIcon name="sync" size={22} /><span>Sync Center</span></Link>
                <button disabled={!count} onClick={() => { restore(); close(); }} type="button"><XpIcon name="bin" size={22} /><span>{count ? `Restore ${count} closed` : "Recycle Bin (empty)"}</span></button>
                <fieldset>
                  <legend><XpIcon name="palette" size={18} /> Appearance</legend>
                  {THEMES.map((item) => (
                    <label key={item.value}>
                      <input checked={theme === item.value} name="theme" onChange={() => { setTheme(item.value); saveTheme(item.value); }} type="radio" value={item.value} />
                      {item.label}
                    </label>
                  ))}
                </fieldset>
              </div>
            </div>
            <form action="/api/auth/logout" className="start-foot" method="post"><button type="submit"><XpIcon name="logoff" size={24} /> Log Off</button></form>
          </div>
        ) : null}
      </div>
      <NavLinks className="task-buttons" label="Primary navigation" size={18} />
      <div className="tray"><TrayClock /></div>
    </footer>
  );
}

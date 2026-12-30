"use client";

import { useEffect, useRef, useState } from "react";

type NowPlayingData = {
  isPlaying: boolean;
  track: string;
  artist: string;
  imageUrl: string | null;
  progressMs: number;
  durationMs: number;
};

function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

/** What is playing now, as a little skinned player that can be moved around. */
export function NowPlaying() {
  const [data, setData] = useState<NowPlayingData | null>(null);
  // Until the button is used, phones get the small version and computers the full one.
  const [choice, setChoice] = useState<boolean | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let mounted = true;
    let timer: number | undefined;

    async function refresh() {
      try {
        const response = await fetch("/api/now-playing", { cache: "no-store" });
        if (!response.ok || response.status === 204) {
          if (mounted) setData(null);
          return;
        }
        const next = (await response.json()) as NowPlayingData;
        if (mounted) setData(next.isPlaying ? next : null);
      } catch {
        if (mounted) setData(null);
      }
    }

    // A backgrounded tab does not need a Spotify round trip every 15 seconds.
    // Polling only while visible saves the rate limit and the battery, and the
    // panel is refreshed the moment the tab comes back.
    function sync() {
      window.clearInterval(timer);
      if (document.hidden) return;
      void refresh();
      timer = window.setInterval(refresh, 15_000);
    }

    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      mounted = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  // Spotify is asked every 15 seconds; the counter runs on its own in between.
  const playing = data !== null;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setData((current) => current && {
      ...current, progressMs: Math.min(current.durationMs, current.progressMs + 1000),
    }), 1000);
    return () => window.clearInterval(timer);
  }, [playing]);

  if (!data) return null;

  const shade = choice ?? window.innerWidth <= 720;

  const progress = data.durationMs
    ? Math.min(100, Math.max(0, (data.progressMs / data.durationMs) * 100))
    : 0;

  return (
    <aside aria-label="Now playing" className="player" data-shade={shade || undefined} style={{ translate: `${offset.x}px ${offset.y}px` }}>
      <div
        className="player-title"
        onPointerDown={(event) => {
          if (event.pointerType === "touch" || (event.target as HTMLElement).closest("button")) return;
          drag.current = { x: event.clientX - offset.x, y: event.clientY - offset.y };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (drag.current) setOffset({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y });
        }}
        onPointerUp={() => { drag.current = null; }}
      >
        <span>ATAKAN.FM</span>
        <button aria-expanded={!shade} aria-label={shade ? "Show the full player" : "Shrink the player"} onClick={() => setChoice(!shade)} type="button">{shade ? "▴" : "▾"}</button>
      </div>
      <div className="player-body">
        <div className="player-lcd">
          <strong className="player-time">{clock(data.progressMs)}</strong>
          <span aria-hidden="true" className="player-bars">{Array.from({ length: 14 }, (_, index) => <i key={index} style={{ animationDelay: `${-(index * 7 % 13) / 9}s`, animationDuration: `${0.7 + (index * 5 % 7) / 10}s` }} />)}</span>
        </div>
        <div className="player-song"><strong>{data.track}</strong><small>{data.artist} ({clock(data.durationMs)})</small></div>
        <span className="player-seek"><i style={{ left: `${progress}%` }} /></span>
      </div>
    </aside>
  );
}

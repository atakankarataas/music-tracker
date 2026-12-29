"use client";

import Link from "next/link";
import { useState } from "react";

import { entityHref, formatNumber } from "@/lib/format";
import type { ListeningEras } from "@/lib/listening-eras";

import styles from "./eras-chart.module.css";

const WIDTH = 600;
const HEIGHT = 44;

function quarterLabel(day: string) {
  return `Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1} ${day.slice(0, 4)}`;
}

/** One small area per artist on a shared scale. Pointing at any row reads the
 * same quarter in all of them, so one artist can be seen replacing another. */
export function ErasChart({ quarters, artists }: ListeningEras) {
  const [active, setActive] = useState<number | null>(null);
  const last = Math.max(quarters.length - 1, 1);
  const max = Math.max(...artists.flatMap((artist) => artist.plays), 1);
  const x = (index: number) => (index / last) * WIDTH;

  function move(key: string) {
    setActive((current) => {
      if (key === "Home") return 0;
      if (key === "End") return quarters.length - 1;
      const from = current ?? quarters.length - 1;
      return Math.min(quarters.length - 1, Math.max(0, from + (key === "ArrowLeft" ? -1 : 1)));
    });
  }

  return (
    <div className={styles.eras}>
      <p aria-live="polite" className={styles.reading}>
        {active === null ? "Each name shows its busiest quarter" : `Plays in ${quarterLabel(quarters[active])}`}
      </p>
      <div
        aria-label="Quarterly plays by artist. Use the arrow keys to read a quarter."
        className={styles.rows}
        onBlur={() => setActive(null)}
        onKeyDown={(event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          move(event.key);
        }}
        onPointerLeave={() => setActive(null)}
        role="group"
        tabIndex={0}
      >
        {artists.map((artist) => {
          const line = artist.plays.map((plays, index) => `${x(index).toFixed(1)},${(HEIGHT - (plays / max) * (HEIGHT - 3)).toFixed(1)}`).join(" L");
          return (
            <div className={styles.row} key={artist.name}>
              <Link href={entityHref("artist", artist.name)}>{artist.name}</Link>
              <div
                className={styles.plot}
                onPointerDown={(event) => read(event)}
                onPointerMove={(event) => read(event)}
              >
                <svg
                  aria-label={`${artist.name}: most plays in ${quarterLabel(quarters[artist.peak])}, ${formatNumber(artist.plays[artist.peak])}`}
                  preserveAspectRatio="none"
                  role="img"
                  viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                >
                  <path className={styles.area} d={`M0,${HEIGHT} L${line} L${WIDTH},${HEIGHT} Z`} />
                  <path className={styles.line} d={`M${line}`} vectorEffect="non-scaling-stroke" />
                </svg>
                {active === null ? null : <i style={{ left: `${(active / last) * 100}%` }} />}
              </div>
              <span className={styles.value}>
                {active === null
                  ? quarterLabel(quarters[artist.peak])
                  : <><strong>{formatNumber(artist.plays[active])}</strong> {Math.round(artist.plays[active]) === 1 ? "play" : "plays"}</>}
              </span>
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className={styles.axis}>
        <span>{quarters[0]?.slice(0, 4)}</span>
        <span>{quarters.at(-1)?.slice(0, 4)}</span>
      </div>
    </div>
  );

  function read(event: React.PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setActive(Math.round(ratio * (quarters.length - 1)));
  }
}

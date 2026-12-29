"use client";

import { useState } from "react";

import type { ChartPoint } from "@/lib/data";
import { formatNumber } from "@/lib/format";

import styles from "./clock-chart.module.css";

const INNER = 66;
const OUTER = 138;
const STEP = (Math.PI * 2) / 24;
const GAP = 0.018;

// Midnight is at the top and noon at the bottom, like a 24-hour clock. Rounded
// so the server and the browser write the same path.
function point(radius: number, angle: number) {
  return `${(160 + radius * Math.sin(angle)).toFixed(2)} ${(160 - radius * Math.cos(angle)).toFixed(2)}`;
}

function wedge(hour: number, outer: number) {
  const from = hour * STEP + GAP;
  const to = (hour + 1) * STEP - GAP;
  return `M${point(INNER, from)}L${point(outer, from)}A${outer.toFixed(2)} ${outer.toFixed(2)} 0 0 1 ${point(outer, to)}L${point(INNER, to)}A${INNER} ${INNER} 0 0 0 ${point(INNER, from)}Z`;
}

/** Plays by local hour around a 24-hour dial. The middle reads the hour being
 * pointed at, or the busiest one. */
export function ClockChart({ data }: { data: ChartPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const max = Math.max(...data.map((item) => item.value), 1);
  const peak = data.findIndex((item) => item.value === max);
  if (!total) return <p>No plays recorded yet.</p>;

  const shown = active ?? Math.max(peak, 0);
  const hour = data[shown];

  return (
    <div
      aria-label="Plays by hour. Use the arrow keys to read each hour."
      className={styles.clock}
      onBlur={() => setActive(null)}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        setActive((shown + (event.key === "ArrowRight" ? 1 : data.length - 1)) % data.length);
      }}
      onPointerLeave={() => setActive(null)}
      role="group"
      tabIndex={0}
    >
      <svg aria-hidden="true" viewBox="0 0 320 320">
        <circle className={styles.guide} cx="160" cy="160" r={OUTER} />
        <circle className={styles.guide} cx="160" cy="160" r={(INNER + OUTER) / 2} />
        {data.map((item, index) => (
          <g
            data-active={index === shown || undefined}
            key={item.label}
            onPointerDown={() => setActive(index)}
            onPointerEnter={() => setActive(index)}
          >
            {/* The whole slice can be pointed at, not only its filled part. */}
            <path className={styles.target} d={wedge(index, OUTER)} />
            <path className={styles.bar} d={wedge(index, INNER + Math.max(2, (item.value / max) * (OUTER - INNER)))} />
          </g>
        ))}
        {[["00", 160, 14], ["06", 308, 164], ["12", 160, 315], ["18", 12, 164]].map(([label, x, y]) => (
          <text key={label} textAnchor="middle" x={x} y={y}>{label}</text>
        ))}
      </svg>
      <p aria-live="polite" className={styles.reading}>
        <small>{active === null ? "Busiest hour" : `${Math.round((hour.value / total) * 1000) / 10}% of plays`}</small>
        <strong>{hour.label}:00</strong>
        <span>{formatNumber(hour.value)} plays</span>
      </p>
    </div>
  );
}

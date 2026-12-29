"use client";

import { useState } from "react";

import styles from "@/app/home.module.css";

type Panel = { key: string; label: string; content: React.ReactNode };

/** Three columns on a wide screen. On a phone they would stack into fifteen
 * rows, so only the chosen one is shown; CSS decides, and every panel stays in
 * the document. */
export function HomeTops({ panels }: { panels: Panel[] }) {
  const [active, setActive] = useState(panels[0]?.key);
  return (
    <section aria-label="Top lists">
      <div className={styles.tabs}>
        {panels.map((panel) => (
          <button aria-pressed={active === panel.key} key={panel.key} onClick={() => setActive(panel.key)} type="button">
            {panel.label}
          </button>
        ))}
      </div>
      <div className={styles.threeColumns}>
        {panels.map((panel) => (
          <div className={styles.topPanel} data-active={active === panel.key || undefined} key={panel.key}>
            {panel.content}
          </div>
        ))}
      </div>
    </section>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

// Closed windows wait in the Recycle Bin until they are restored or the page
// is left. Kept outside React so the desktop and the taskbar can both read it.
let closed: ReadonlyArray<() => void> = [];
const listeners = new Set<() => void>();

function setClosed(next: ReadonlyArray<() => void>) {
  closed = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useRecycleBin() {
  const count = useSyncExternalStore(subscribe, () => closed.length, () => 0);
  return { count, restore: () => closed.forEach((reopen) => reopen()) };
}

export function Window({
  children,
  className = "",
  page = false,
  home = false,
}: {
  children: React.ReactNode;
  className?: string;
  /** A page's main window: closing it goes back to the desktop. */
  page?: boolean;
  home?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"normal" | "min" | "max" | "closed">("normal");

  useEffect(() => {
    if (mode !== "max") return;
    const leave = (event: KeyboardEvent) => { if (event.key === "Escape") setMode("normal"); };
    document.addEventListener("keydown", leave);
    return () => document.removeEventListener("keydown", leave);
  }, [mode]);

  useEffect(() => {
    if (mode !== "closed") return;
    const reopen = () => setMode("normal");
    setClosed([...closed, reopen]);
    return () => setClosed(closed.filter((item) => item !== reopen));
  }, [mode]);

  if (mode === "closed") return null;

  const toggle = (next: "min" | "max") => setMode((current) => (current === next ? "normal" : next));
  return (
    <section className={`surface ${className}`.trim()} data-window={mode}>
      {children}
      <span className="window-buttons">
        <button aria-label={mode === "min" ? "Restore window" : "Minimise window"} data-kind="min" onClick={() => toggle("min")} title={mode === "min" ? "Restore" : "Minimise"} type="button" />
        <button aria-label={mode === "max" ? "Restore window" : "Maximise window"} data-kind={mode === "max" ? "restore" : "max"} onClick={() => toggle("max")} title={mode === "max" ? "Restore" : "Maximise"} type="button" />
        {home ? null : (
          <button aria-label="Close window" data-kind="close" onClick={() => (page ? router.push("/") : setMode("closed"))} title="Close" type="button" />
        )}
      </span>
    </section>
  );
}

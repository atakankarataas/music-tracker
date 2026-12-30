/** Small hand-drawn icons in the spirit of early-2000s desktops. All drawn for
 * this site on a 32px grid; none are copied from an operating system. */
export type IconName =
  | "home" | "library" | "insights" | "discover" | "wrapped" | "search" | "sync"
  | "artist" | "album" | "track" | "clock" | "calendar" | "trophy" | "bin" | "help"
  | "error" | "palette" | "logoff" | "window" | "back" | "forward";

const art: Record<IconName, React.ReactNode> = {
  home: <><path d="M4 16 16 5l12 11v2h-3v10H7V18H4z" fill="#f7e9c0" stroke="#6b4a1e" /><path d="M2 16 16 3l14 13-2 2L16 7 4 18z" fill="#d8452e" stroke="#7c1d10" /><path d="M13 19h6v9h-6z" fill="#7a4a21" /><path d="M9 19h3v3H9zm11 0h3v3h-3z" fill="#5ab0f2" /></>,
  library: <><path d="M3 8h10l3 3h13v17H3z" fill="#e8b43a" stroke="#8a6410" /><path d="M3 13h26v15H3z" fill="#ffdf7e" stroke="#8a6410" /><path d="M4 14h24v3H4z" fill="#fff4c4" /><path d="M14 25v-8l7-1v7" fill="none" stroke="#2456c9" strokeWidth="2" /><circle cx="12.5" cy="25" r="2" fill="#2456c9" /><circle cx="19.5" cy="23" r="2" fill="#2456c9" /></>,
  insights: <><path d="M3 4h26v20H3z" fill="#d6d9e2" stroke="#4d5568" /><path d="M5 6h22v16H5z" fill="#04160a" /><path d="M6 18l4-6 4 4 4-9 4 7 4-3" fill="none" stroke="#35f05a" strokeWidth="2" /><path d="M11 24h10v3h3v2H8v-2h3z" fill="#aeb4c3" stroke="#4d5568" /></>,
  discover: <><circle cx="16" cy="16" r="12.5" fill="#fdfdfb" stroke="#2c4f93" strokeWidth="3" /><path d="m22 9-4 9-8 5 4-9z" fill="#e2412c" /><path d="m18 18-8 5 4-9z" fill="#8fa3c8" /><circle cx="16" cy="16" r="1.8" fill="#223" /></>,
  wrapped: <><path d="M4 13h24v16H4z" fill="#3f86ec" stroke="#173f8c" /><path d="M3 9h26v6H3z" fill="#6aa8ff" stroke="#173f8c" /><path d="M13.500 9h5v20h-5z" fill="#ffd23f" /><path d="M16 9C9 9 7 3 11 3c3 0 5 6 5 6s2-6 5-6c4 0 2 6-5 6z" fill="#ffd23f" stroke="#a87c00" /></>,
  search: <><path d="m19 19 9 9" stroke="#7a4d16" strokeWidth="5" strokeLinecap="round" /><circle cx="13" cy="13" r="9" fill="#cfe9ff" stroke="#53627d" strokeWidth="3" /><path d="M8 12c1-3 3-4 5-4" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" /></>,
  sync: <><path d="M5 15A11 11 0 0 1 24 8l3-3v10H17l4-4a7 7 0 0 0-12 4z" fill="#38b53c" stroke="#13661a" /><path d="M27 17A11 11 0 0 1 8 24l-3 3V17h10l-4 4a7 7 0 0 0 12-4z" fill="#3f86ec" stroke="#173f8c" /></>,
  artist: <><path d="M4 29c0-8 5-11 12-11s12 3 12 11z" fill="#3d8f3f" stroke="#1c521e" /><path d="m12 18 4 6 4-6z" fill="#fff" /><circle cx="16" cy="11" r="7.5" fill="#f5c795" stroke="#8a5a2b" /><path d="M8.500 11C8 5 12 2.500 16 2.500S24 5 23.500 11C21 9 18 8 14 8c-2 0-4 1-5.500 3z" fill="#6b431c" /></>,
  album: <><circle cx="16" cy="16" r="13" fill="#dfe6f3" stroke="#5d6b88" /><path d="M16 16 7 6.600A13 13 0 0 1 16 3z" fill="#b8f0d0" /><path d="M16 16 25 25.400A13 13 0 0 1 16 29z" fill="#d9c2ff" /><path d="m16 16 13 0a13 13 0 0 0-3.800-9.200z" fill="#fff" /><circle cx="16" cy="16" r="5" fill="#a9b6cf" stroke="#5d6b88" /><circle cx="16" cy="16" r="2" fill="#fff" /></>,
  track: <><path d="M6 2h15l6 6v22H6z" fill="#fff" stroke="#66718a" /><path d="M21 2v6h6z" fill="#cdd6e8" stroke="#66718a" /><path d="M13 23V12l8-2v11" fill="none" stroke="#2456c9" strokeWidth="2.4" /><circle cx="11" cy="23.5" r="2.6" fill="#2456c9" /><circle cx="19" cy="21.5" r="2.6" fill="#2456c9" /></>,
  clock: <><circle cx="16" cy="16" r="12.5" fill="#fff" stroke="#3f69b8" strokeWidth="3" /><path d="M16 8v8l5 3" fill="none" stroke="#223" strokeWidth="2.2" strokeLinecap="round" /></>,
  calendar: <><path d="M4 6h24v23H4z" fill="#fff" stroke="#66718a" /><path d="M4 6h24v7H4z" fill="#d8452e" stroke="#7c1d10" /><path d="M10 3v6M22 3v6" stroke="#444" strokeWidth="2.5" /><path d="M8 17h4v3H8zm6 0h4v3h-4zm6 0h4v3h-4zM8 23h4v3H8zm6 0h4v3h-4z" fill="#7fa6e8" /></>,
  trophy: <><path d="M9 4h14v7c0 6-3 9-7 9s-7-3-7-9z" fill="#ffcf3f" stroke="#946a00" /><path d="M9 7H4c0 5 2 8 6 8M23 7h5c0 5-2 8-6 8" fill="none" stroke="#c18d0c" strokeWidth="2" /><path d="M14 20h4v4h4v4H10v-4h4z" fill="#e0a51c" stroke="#946a00" /><path d="M12 6h3v9c-2-1-3-3-3-5z" fill="#fff3b8" /></>,
  bin: <><path d="M7 9h18l-2 20H9z" fill="#dce9f2" stroke="#5a7287" /><ellipse cx="16" cy="9" rx="9.5" ry="3" fill="#f7fcff" stroke="#5a7287" /><path d="m12 18 4-5 4 5m-8 1h8l-4 5z" fill="none" stroke="#2f9a4b" strokeWidth="2" /></>,
  help: <><circle cx="16" cy="16" r="13" fill="#3f86ec" stroke="#173f8c" /><path d="M12 12c0-5 8-5 8 0 0 3-4 3-4 6" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" /><circle cx="16" cy="23" r="1.9" fill="#fff" /></>,
  error: <><circle cx="16" cy="16" r="13" fill="#e2412c" stroke="#7c1d10" /><path d="m11 11 10 10m0-10L11 21" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" /></>,
  palette: <><path d="M16 4C8 4 3 9 3 16s6 12 12 12c4 0 2-4 3-6s10 1 11-6c1-8-5-12-13-12z" fill="#f0d9b0" stroke="#80602d" /><circle cx="10" cy="13" r="2.5" fill="#d8452e" /><circle cx="17" cy="9.5" r="2.5" fill="#ffcf3f" /><circle cx="23.5" cy="13" r="2.5" fill="#38b53c" /><circle cx="10" cy="20" r="2.5" fill="#3f86ec" /></>,
  logoff: <><rect x="3" y="3" width="26" height="26" rx="5" fill="#e98a1f" stroke="#8a4a05" /><path d="M18 9h5v14h-5M8 16h9m-4-5 5 5-5 5" fill="none" stroke="#fff" strokeWidth="2.8" /></>,
  window: <><path d="M3 5h26v22H3z" fill="#fff" stroke="#1d4aa8" /><path d="M3 5h26v6H3z" fill="#2f71e8" stroke="#1d4aa8" /><path d="M7 15h10M7 19h16M7 23h12" stroke="#8fa3c8" strokeWidth="2" /></>,
  back: <><circle cx="16" cy="16" r="13.5" fill="#43b13d" stroke="#1d6e1a" /><path d="M23 16H10m6-7-7 7 7 7" fill="none" stroke="#fff" strokeWidth="3.5" /></>,
  forward: <><circle cx="16" cy="16" r="13.5" fill="#43b13d" stroke="#1d6e1a" /><path d="M9 16h13m-6-7 7 7-7 7" fill="none" stroke="#fff" strokeWidth="3.5" /></>,
};

export function XpIcon({ name, size = 16 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" className="xp-icon" height={size} viewBox="0 0 32 32" width={size}>{art[name]}</svg>;
}

const guesses: Array<[RegExp, IconName]> = [
  [/artist|character/i, "artist"], [/album/i, "album"], [/on this day|days|dates/i, "calendar"],
  [/track|song|repeat/i, "track"], [/recent|clock|finds you/i, "clock"], [/milestone|worth/i, "trophy"],
  [/genre|mood/i, "discover"], [/history|months|year|week|eras|activity|time/i, "insights"],
];

/** Picks a title bar icon from the words in the title. */
export function iconFor(title: string): IconName {
  return guesses.find(([words]) => words.test(title))?.[1] ?? "window";
}

export const THEMES = [
  { value: "luna", label: "XP Blue" },
  { value: "olive", label: "XP Olive" },
  { value: "silver", label: "XP Silver" },
  { value: "aero", label: "Windows 7" },
] as const;

export type Theme = (typeof THEMES)[number]["value"];
export const THEME_COOKIE = "desktop-theme";

export function parseTheme(value: string | undefined): Theme {
  return THEMES.find((theme) => theme.value === value)?.value ?? "luna";
}

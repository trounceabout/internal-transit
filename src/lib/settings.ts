// settings.ts — the visitor's saved settings, shared by the settings popover
// (src/components/settings/SettingsMenu.astro) and the rest of the site.
//
// Three settings, each saved in localStorage:
//   theme   "light" | "dark" | "system"   (key "theme"; default dark)
//   crt     0-100, in steps of 10         (key "crt-strength"; default 50)
//   sounds  on / off                      (key "button-sounds"; default on)
//
// The inline script in BaseLayout applies theme and CRT before first paint so
// nothing flashes; this module reads and writes the same keys. If you change a
// key, default or the apply logic here, change that script to match.
export type ThemePref = "light" | "dark" | "system";

export const DEFAULTS = { theme: "dark" as ThemePref, crt: 50, sounds: true };
export const CRT_STEP = 10;

const KEY = {
  theme: "theme",
  crt: "crt-strength",
  sounds: "button-sounds",
} as const;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage can be blocked (private mode, strict settings)
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not saved, but the setting still applies for this page view.
  }
}

// ─── Theme ───────────────────────────────────────────────────────────────────
export function getThemePref(): ThemePref {
  const value = read(KEY.theme);
  return value === "light" || value === "system" ? value : DEFAULTS.theme;
}

export function setThemePref(pref: ThemePref) {
  write(KEY.theme, pref);
}

// ─── CRT effect ──────────────────────────────────────────────────────────────
export function getCrt(): number {
  const parsed = parseInt(read(KEY.crt) ?? "", 10);
  if (!Number.isFinite(parsed)) return DEFAULTS.crt;
  return Math.min(100, Math.max(0, parsed));
}

// Sets the strength on <html>: --crt is 0-1 and drives every overlay layer in
// global.css; the data-crt attribute is what shows or hides them.
export function applyCrt(percent: number) {
  const root = document.documentElement;
  // The colour fringing's strength lives inside its SVG filter (see
  // CrtOverlay.astro): the cube of the strength, so it only shows near the top.
  const mix = document.querySelector("[data-crt-mix]");
  const fringe = (percent / 100) ** 3;
  mix?.setAttribute("k2", String(fringe));
  mix?.setAttribute("k3", String(1 - fringe));
  root.style.setProperty("--crt", String(percent / 100));
  root.toggleAttribute("data-crt", percent > 0);
}

export function setCrt(percent: number) {
  write(KEY.crt, String(percent));
  applyCrt(percent);
}

// ─── Button sounds ───────────────────────────────────────────────────────────
export function getSounds(): boolean {
  return read(KEY.sounds) !== "off";
}

export function setSounds(on: boolean) {
  write(KEY.sounds, on ? "on" : "off");
}

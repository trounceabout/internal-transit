// theme.ts — theme switching, used by the settings popover.
//
// The theme setting is "light", "dark" or "system" (see settings.ts). What the
// page actually shows is the `dark` class on <html>: "system" picks it from the
// operating system's colour scheme. The initial value is applied by the inline
// script in BaseLayout (before first paint, to avoid a flash); this module
// handles *changing* it.
import { prefersReducedMotion } from "@/lib/animations";
import { getThemePref, setThemePref, type ThemePref } from "@/lib/settings";

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

// The most recent theme change, so an earlier one finishing late can't clear the
// sweep marker out from under a newer one.
let latest: ViewTransition | null = null;

// The theme a queued (not yet applied) change will switch to. The view
// transition applies its change a frame later, so "what is the page showing?"
// has to account for a change that is still waiting; otherwise two quick
// changes (a held arrow key) could each decide they have nothing to do.
let pendingDark: boolean | null = null;

export function resolveDark(pref: ThemePref): boolean {
  if (pref === "system") return darkQuery().matches;
  return pref === "dark";
}

export function setTheme(pref: ThemePref) {
  setThemePref(pref);
  const root = document.documentElement;
  const goingDark = resolveDark(pref);
  const showingDark = pendingDark ?? root.classList.contains("dark");
  if (goingDark === showingDark) return; // looks the same

  // Reads the saved setting when it runs, not the value from when it was queued,
  // so if several changes pile up the page always ends on the latest one.
  const apply = () => {
    pendingDark = null;
    root.classList.toggle("dark", resolveDark(getThemePref()));
  };

  // The View Transitions API snapshots the page before and after the
  // callback runs, so the .dark toggle inside it happens instantly and the
  // browser animates between the two snapshots. The data attribute tells
  // global.css which sweep-direction keyframes to play.
  if (!document.startViewTransition || prefersReducedMotion()) {
    apply();
    return;
  }
  pendingDark = goingDark;
  root.dataset.themeSweepDirection = goingDark ? "dark" : "light";
  const transition = document.startViewTransition(apply);
  latest = transition;
  // The sweep keyframes in global.css are keyed off this attribute, so clear it
  // when the sweep is done: otherwise the next page navigation would inherit
  // "no cross-fade" from the theme change.
  transition.finished.finally(() => {
    if (latest === transition) delete root.dataset.themeSweepDirection;
  });
}

// In "system" mode, follow the operating system when it switches between light
// and dark while the page is open (no sweep: the visitor didn't ask for it).
export function watchSystemTheme() {
  darkQuery().addEventListener("change", () => {
    if (getThemePref() !== "system") return;
    document.documentElement.classList.toggle("dark", resolveDark("system"));
  });
}

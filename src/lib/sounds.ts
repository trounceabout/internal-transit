// sounds.ts — the click sound on buttons (the player itself is soundPlayer.ts).
//
// What makes a sound, for now: a real mouse click (not keyboard, touch or pen) on
// an action button (.action-button) or an element marked data-sound (the
// settings button and its controls). The "press" recording plays when the mouse
// goes down and a "release" recording when it comes up, like a real button.
// Switched off by the "Button sounds" setting.
import { getSounds } from "@/lib/settings";

const BUTTON = ".action-button, [data-sound]";

// The player (and Howler) are loaded the first time they're needed.
let player: Promise<typeof import("@/lib/soundPlayer")> | null = null;
const loadPlayer = () => (player ??= import("@/lib/soundPlayer"));

export function initSounds() {
  // Module scripts only run once per full page load, but guard anyway so a
  // second import can never double up the listeners (which would double the
  // sound).
  const w = window as unknown as { __soundsBound?: boolean };
  if (w.__soundsBound) return;
  w.__soundsBound = true;

  // Start loading the player and the sound file once the page is idle, so the
  // first click already has it. (Only when sounds are on: otherwise nothing is
  // downloaded.)
  const preload = () => {
    if (getSounds()) void loadPlayer().then((p) => p.loadSound());
  };
  if ("requestIdleCallback" in window) requestIdleCallback(preload);
  else setTimeout(preload, 1000);

  document.addEventListener(
    "pointerdown",
    (event) => {
      // Mouse only, and only the main button.
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      if (!getSounds()) return;
      const target = event.target as Element | null;
      const button = target?.closest<HTMLElement>(BUTTON);
      if (!button || button.matches(":disabled, [aria-disabled='true']"))
        return;

      void loadPlayer().then((p) => p.playPress());
      // The release sound plays wherever the mouse comes up, even if it has
      // moved off the button, like a real button's release.
      // A press can also end in pointercancel (e.g. dragging a link starts a
      // native drag), which fires no pointerup; whichever comes first removes
      // both listeners so a stale one can't play on some later mouse-up.
      const end = new AbortController();
      window.addEventListener(
        "pointerup",
        () => {
          end.abort();
          void loadPlayer().then((p) => p.playRelease());
        },
        { signal: end.signal },
      );
      window.addEventListener("pointercancel", () => end.abort(), {
        signal: end.signal,
      });
    },
    true,
  );
}

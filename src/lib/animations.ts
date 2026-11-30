import { animate, stagger } from "motion";

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// The faces the above-the-fold text is set in (see global.css). Loading them
// by name here rather than waiting on `document.fonts.ready` matters: that
// promise resolves immediately if the browser hasn't started fetching anything
// yet, which is exactly the situation on a fresh page load.
const CRITICAL_FONTS = [
  '400 1em "IBM Plex Mono"',
  '500 1em "IBM Plex Mono"',
  '400 1em "IBM Plex Sans Variable"',
  '400 1em "Redaction 35"',
  'italic 400 1em "Redaction 35"',
];

// Resolves once the page's main web fonts are loaded, or after `timeoutMs`
// whichever comes first (a slow font must never keep the page hidden).
//
// The reveal animations wait on this. Content starts hidden and fades in; if a
// font arrived in the middle of that, the text would re-flow (a visible flash)
// each time one did. Starting the fade once the fonts are in avoids it.
export function fontsReady(timeoutMs = 1500): Promise<unknown> {
  if (!("fonts" in document)) return Promise.resolve();
  const loaded = Promise.all(
    CRITICAL_FONTS.map((face) => document.fonts.load(face).catch(() => [])),
  );
  const timeout = new Promise((resolve) => setTimeout(resolve, timeoutMs));
  return Promise.race([loaded, timeout]);
}

export async function runFadeUpStagger(selector = "[data-animate]") {
  if (prefersReducedMotion()) {
    document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      el.style.opacity = "1";
    });
    return;
  }

  await fontsReady();
  // The page may have changed while we waited, so look the elements up now.
  const elements = document.querySelectorAll<HTMLElement>(selector);
  if (elements.length === 0) return;

  animate(
    elements,
    { opacity: [0, 1], y: [16, 0] },
    { duration: 0.5, delay: stagger(0.06), ease: [0.22, 1, 0.36, 1] },
  );
}

// Triggers the "Approach" section's grid background (see
// .ping-section--approach::before in ProjectLayout.astro) once the section
// scrolls into view, by adding a .grid-active class the CSS keyframe
// (gridSequence, in global.css) is keyed off of.
export function observeGridReveal(selector = ".ping-section--approach") {
  const elements = document.querySelectorAll<HTMLElement>(selector);
  if (elements.length === 0) return;

  if (prefersReducedMotion()) {
    elements.forEach((el) => {
      el.classList.add("grid-active");
    });
    return;
  }

  const observer = new IntersectionObserver(
    (entries, obs) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("grid-active");
        // Fire once per page view — don't replay the fade if the reader
        // scrolls back past this section again.
        obs.unobserve(entry.target);
      }
    },
    // Fires once the top of the section is a quarter of the way up the window
    // (the section's top edge crosses 75% of the window height) rather than
    // when some fraction of it is visible. "The approach" is one very tall
    // section, and a fraction of it means very different things on different
    // windows: it can be unreachable on a short window (never fires), or just a
    // sliver of the section's own empty top padding on a tall one.
    { threshold: 0, rootMargin: "0px 0px -25% 0px" },
  );

  elements.forEach((el) => observer.observe(el));
}

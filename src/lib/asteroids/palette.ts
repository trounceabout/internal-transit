// palette.ts — the game's colors, read from the site's own theme tokens.
//
// A canvas can't use CSS variables directly (fillStyle wants a real color), so
// we ask the browser for each token's current value instead. Reading them each
// time the game opens means the game follows whichever theme is active.
//
// The mapping (the only place it lives, so it's easy to change):
//   bg     --portfolio-bg      page background
//   ink    --portfolio-ink     stars and rocks: cream in dark mode, near-black in light
//   accent --portfolio-accent  the player's ship (teal)

export interface Palette {
  bg: string;
  ink: string;
  accent: string;
}

export function readPalette(): Palette {
  const styles = getComputedStyle(document.documentElement);
  // Fallbacks are the dark-theme values, used only if a token is ever missing.
  const read = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  return {
    bg: read("--portfolio-bg", "#18181b"),
    ink: read("--portfolio-ink", "#fff9f2"),
    accent: read("--portfolio-accent", "#40c6b0"),
  };
}

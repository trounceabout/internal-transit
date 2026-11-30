// stars.ts — the static starfield behind the game.
//
// Stars are drawn onto a deliberately tiny canvas (see PIXEL_SIZE in the
// overlay) and scaled up with `image-rendering: pixelated`, so every star is a
// crisp square "pixel" in the Ship Miner style rather than a smooth dot.

// Brightness range from the design: faintest star 5%, brightest 85%.
const MIN_ALPHA = 0.05;
const MAX_ALPHA = 0.85;
// Roughly 1 in 12 stars is a "+" sparkle, like Ship Miner's brighter stars.
const SPARKLE_CHANCE = 0.08;
// Sparkles stay in the brighter half of the range so they read as a "+" shape
// and don't vanish into the background.
const SPARKLE_MIN_ALPHA = 0.5;
const STAR_COUNT = 240;

export interface Star {
  // Position as a fraction of the screen (0 to 1), not pixels, so the same
  // stars can be redrawn at any window size without reshuffling.
  x: number;
  y: number;
  alpha: number;
  sparkle: boolean;
}

export function makeStars(count = STAR_COUNT): Star[] {
  return Array.from({ length: count }, () => {
    const sparkle = Math.random() < SPARKLE_CHANCE;
    // Raising random() to a power > 1 piles values toward 0, so most stars are
    // faint and only a few are bright. An even spread looked too busy.
    const t = Math.random() ** 1.5;
    const min = sparkle ? SPARKLE_MIN_ALPHA : MIN_ALPHA;
    return {
      x: Math.random(),
      y: Math.random(),
      alpha: min + (MAX_ALPHA - min) * t,
      sparkle,
    };
  });
}

// Draws every star onto `ctx`. `width`/`height` are the canvas's pixel size.
export function drawStars(
  ctx: CanvasRenderingContext2D,
  stars: Star[],
  width: number,
  height: number,
  color: string,
) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = color;

  for (const star of stars) {
    // Math.floor snaps each star onto the pixel grid. Without it a star would
    // land between pixels and get smeared across two of them.
    const x = Math.floor(star.x * width);
    const y = Math.floor(star.y * height);
    // globalAlpha is how we get "light color at 5-85% opacity" without having
    // to parse the theme's color value.
    ctx.globalAlpha = star.alpha;
    ctx.fillRect(x, y, 1, 1);

    if (star.sparkle) {
      // The "+": four one-pixel arms around the center pixel.
      ctx.fillRect(x - 1, y, 1, 1);
      ctx.fillRect(x + 1, y, 1, 1);
      ctx.fillRect(x, y - 1, 1, 1);
      ctx.fillRect(x, y + 1, 1, 1);
    }
  }
  // Leave the context tidy for whoever draws next.
  ctx.globalAlpha = 1;
}

// title.ts — the dithered, slanted title logo, drawn pixel by pixel.
//
// There's no font file and no image: each letter is a tiny hand-written grid
// (GLYPHS below), scaled up and shaded in code. That gives full control over
// every pixel, which is what the Ship Miner look is made of.
//
// How a title is built, in order:
//   1. LETTER MASK   stamp each glyph, scaled up, into a grid of on/off pixels.
//   2. FACE          fill the letters with a "dither" (a regular pattern of dots
//                    that fakes shading with one color): solid at the top,
//                    sparser toward the bottom. Edge pixels stay solid, which
//                    draws a crisp outline.
//   3. EXTRUSION     a diagonal trail behind the letters, in a sparse dot
//                    grid, so the letters look like thick slabs.
//   4. PERSPECTIVE   squeeze each row horizontally, narrower at the top, so the
//                    whole logo leans back like a title scroll. Done per row of
//                    pixels (not with a CSS transform) so the pixels stay crisp.

// Each glyph is 5 columns by 7 rows. "#" is on, "." is off. Only the letters the
// title needs are defined; to change the title, add the glyphs it uses.
const GLYPHS: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
};

const GLYPH_W = 5;
const GLYPH_H = 7;
// Title pixels per glyph cell: how chunky the letters are.
const SCALE = 4;
// Blank glyph cells between letters.
const LETTER_GAP = 1;
// How far the diagonal extrusion trails behind the letters, in title pixels.
const EXTRUDE = 3;
// Empty border around the logo so the extrusion and outline never clip.
const MARGIN = 2;
// Width of the top row relative to the bottom row (1 = no perspective).
const TOP_SCALE = 0.85;
// The top part of each letter (as a fraction of its height) stays fully solid;
// the dither only starts below it. Keeps the letter shapes readable.
const SOLID_FRACTION = 0.4;
// How dense the dither is at the very bottom of the letters (1 = solid).
const BOTTOM_DENSITY = 0.35;

// A 4x4 "Bayer" matrix: the classic ordered-dither threshold pattern. A pixel is
// switched on when the shading level beats the number at its spot in the grid,
// which spreads the dots evenly instead of clumping them.
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

// Draws `text` onto `canvas` in `color`. The canvas is resized to fit; the
// caller scales it up for display (pixelated), so one canvas pixel = one step.
export function drawTitle(
  canvas: HTMLCanvasElement,
  text: string,
  color: string,
) {
  const letters = text.toUpperCase().split("");
  const faceW =
    letters.length * GLYPH_W * SCALE +
    (letters.length - 1) * LETTER_GAP * SCALE;
  const faceH = GLYPH_H * SCALE;
  const w = faceW + EXTRUDE + MARGIN * 2;
  const h = faceH + EXTRUDE + MARGIN * 2;

  // 1. LETTER MASK: one byte per pixel, 1 = part of a letter.
  const mask = new Uint8Array(w * h);
  letters.forEach((letter, i) => {
    const glyph = GLYPHS[letter];
    if (!glyph) return;
    const originX = MARGIN + i * (GLYPH_W + LETTER_GAP) * SCALE;
    for (let gy = 0; gy < GLYPH_H; gy++) {
      for (let gx = 0; gx < GLYPH_W; gx++) {
        if (glyph[gy][gx] !== "#") continue;
        // Each lit glyph cell becomes a SCALE x SCALE block of pixels.
        for (let dy = 0; dy < SCALE; dy++) {
          for (let dx = 0; dx < SCALE; dx++) {
            mask[(MARGIN + gy * SCALE + dy) * w + originX + gx * SCALE + dx] =
              1;
          }
        }
      }
    }
  });
  const inMask = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;

  // 2 + 3. FACE and EXTRUSION: decide which pixels are drawn, before warping.
  const flat = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (inMask(x, y)) {
        const isEdge =
          !inMask(x - 1, y) ||
          !inMask(x + 1, y) ||
          !inMask(x, y - 1) ||
          !inMask(x, y + 1);
        // Solid (1) for the top SOLID_FRACTION of the letter, then fading to
        // BOTTOM_DENSITY at the bottom. `fade` is 0 through the solid part and
        // rises to 1 over the rest.
        const down = (y - MARGIN) / faceH;
        const fade = Math.max(
          0,
          (down - SOLID_FRACTION) / (1 - SOLID_FRACTION),
        );
        const shade = 1 - fade * (1 - BOTTOM_DENSITY);
        flat[y * w + x] = isEdge || shade * 16 > BAYER[y & 3][x & 3] ? 1 : 0;
        continue;
      }
      // Not a letter: it's extrusion if a letter sits up-and-left of here.
      let behind = false;
      for (let i = 1; i <= EXTRUDE && !behind; i++) {
        behind = inMask(x - i, y - i);
      }
      // Light every other pixel on every other row: a sparse 25% dot grid, much
      // fainter than the letters so it reads as a shadow, not more letter.
      if (behind && (x & 1) === 0 && (y & 1) === 0) flat[y * w + x] = 1;
    }
  }

  // 4. PERSPECTIVE: for each output row, sample the flat image through a
  // horizontal squeeze that's strongest at the top. Nearest-neighbor sampling
  // (Math.floor) keeps every output pixel a clean on/off square.
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = color;
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1);
    const squeeze = TOP_SCALE + (1 - TOP_SCALE) * t;
    for (let x = 0; x < w; x++) {
      const sx = Math.floor((x - w / 2) / squeeze + w / 2);
      if (sx >= 0 && sx < w && flat[y * w + sx] === 1) ctx.fillRect(x, y, 1, 1);
    }
  }
}

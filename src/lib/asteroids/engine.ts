// engine.ts — the whole game: input, physics, collisions, lives, score, waves
// and drawing, for the ship, its bullets and the rocks.
//
// Everything is measured in CANVAS pixels: the game canvas is a small grid that
// CSS scales up (see PIXEL_SIZE in the overlay), so a position of 10 here means
// 10 big chunky pixels on screen. That keeps every drawn thing on the pixel grid.
//
// The engine owns everything that "runs": the animation loop and the keyboard
// listeners. startEngine() starts them and the returned stop() removes them all,
// so nothing can keep running after the game closes.

import type { Palette } from "./palette";

export interface Engine {
  stop(): void;
}

// What the screen around the game (the HUD) needs to show.
export interface HudState {
  score: number;
  lives: number;
  level: number;
}

// The engine only draws the game itself. Anything else the visitor sees (the
// score readout, the game-over screen) lives in the page, and the engine tells
// it when to update through these two callbacks.
export interface EngineHooks {
  // Score, lives or level changed (also called once at the start).
  onChange(state: HudState): void;
  // The last life is gone and the ship's wreckage has finished flying.
  onGameOver(score: number): void;
}

// --- Tuning. Units are canvas pixels and seconds. -------------------------
const TURN_SPEED = 4.2; // radians per second (about 240 degrees/s)
const THRUST = 110; // acceleration while thrusting, in px/s per second
const DRAG = 0.5; // fraction of speed lost per second; makes the ship coast down
const MAX_SPEED = 130; // top speed, px/s
const BULLET_SPEED = 190; // px/s
const BULLET_LIFE = 1.1; // seconds before a bullet fades away
const FIRE_COOLDOWN = 0.22; // seconds between shots while holding Space
const MAX_BULLETS = 5; // on screen at once

// Rocks come in three sizes: 3 = large, 2 = medium, 1 = small. These two lists
// are indexed by size (slot 0 is unused) so ROCK_RADIUS[rock.size] just works.
type RockSize = 1 | 2 | 3;
const ROCK_RADIUS = [0, 4, 8, 14]; // canvas px; ship is about 9px tall
// [slowest, fastest] drift speed in px/s. Smaller rocks are quicker.
const ROCK_SPEED: [number, number][] = [
  [0, 0],
  [35, 60],
  [25, 45],
  [15, 30],
];
const ROCK_SPIN = 1; // fastest rotation, in radians per second
const WAVE_SIZE = 4; // large rocks in the first wave; each level adds one
const MAX_WAVE_SIZE = 9; // ...up to this many
const WAVE_DELAY = 1.5; // seconds of calm before the next wave appears
// New rocks never spawn closer than this to the ship, so a wave can't start on
// top of the player.
const SAFE_DISTANCE = 70;

// --- Scoring, lives and the ship getting hit ---
const POINTS = [0, 100, 50, 20]; // by rock size: small rocks are the hardest
const STARTING_LIVES = 3;
const SHIP_RADIUS = 3; // the ship's hit circle, in canvas px
// Rocks are lumpy, so their hit circle is a bit smaller than the radius they're
// drawn at; otherwise a near miss would still count as a hit.
const ROCK_HIT_SCALE = 0.85;
const RESPAWN_DELAY = 1.4; // seconds after a hit before the ship returns
const RESPAWN_CLEARANCE = 30; // the ship waits until the middle is this clear
const MAX_RESPAWN_WAIT = 3; // ...but never longer than this extra time
const INVULNERABLE_TIME = 2.5; // safe seconds after returning (it blinks)
const GAME_OVER_DELAY = 1.2; // seconds after the last hit before "game over"
const DEBRIS_LIFE = 1.4; // seconds the wreckage keeps drifting

// The ship's outline in its own coordinates: (0,0) is its center, the nose
// points up (negative y). Three points make the triangle.
const SHIP_POINTS: [number, number][] = [
  [0, -5],
  [3.5, 4],
  [-3.5, 4],
];

// Keys, matched by `event.code` (the physical key, so WASD works on any
// keyboard layout, not by the letter it types).
const LEFT_KEYS = ["KeyA", "ArrowLeft"];
const RIGHT_KEYS = ["KeyD", "ArrowRight"];
const THRUST_KEYS = ["KeyW", "ArrowUp"];
const FIRE_KEYS = ["Space"];
const GAME_KEYS = new Set([
  ...LEFT_KEYS,
  ...RIGHT_KEYS,
  ...THRUST_KEYS,
  ...FIRE_KEYS,
]);

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

// A loose piece of the wrecked ship: one line segment, tumbling away.
interface Debris {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  length: number;
  life: number;
}

interface Rock {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number; // current rotation, radians
  spin: number; // radians per second (can be negative)
  size: RockSize;
  radius: number;
  // The outline: points around the rock's center, before rotation.
  shape: [number, number][];
}

// Wraps a position around so leaving one edge re-enters from the opposite one.
// (A plain `%` can return negatives in JavaScript, hence the extra step.)
const wrap = (value: number, max: number) => ((value % max) + max) % max;

// The distance between two coordinates on a screen that wraps around: either
// straight across, or the short way through the edge, whichever is smaller. So a
// bullet just past the right edge can still hit a rock just past the left one.
const wrappedGap = (a: number, b: number, max: number) => {
  const gap = Math.abs(a - b);
  return Math.min(gap, max - gap);
};

const random = (min: number, max: number) => min + Math.random() * (max - min);

// A jagged outline: a ring of 8-11 points around the center, each pushed in or
// out to somewhere between 80% and 110% of the radius.
function makeShape(radius: number): [number, number][] {
  const count = 8 + Math.floor(Math.random() * 4);
  return Array.from({ length: count }, (_, i) => {
    const around = (i / count) * Math.PI * 2;
    const reach = radius * random(0.8, 1.1);
    return [Math.cos(around) * reach, Math.sin(around) * reach];
  });
}

// Makes a rock of the given size at a position, drifting off in a random
// direction. `extraVx/extraVy` is added on top (used so a broken rock's pieces
// carry on in roughly the parent's direction).
function makeRock(
  size: RockSize,
  x: number,
  y: number,
  extraVx = 0,
  extraVy = 0,
): Rock {
  const [slowest, fastest] = ROCK_SPEED[size];
  const heading = random(0, Math.PI * 2);
  const speed = random(slowest, fastest);
  return {
    x,
    y,
    vx: Math.cos(heading) * speed + extraVx,
    vy: Math.sin(heading) * speed + extraVy,
    angle: random(0, Math.PI * 2),
    spin: random(-ROCK_SPIN, ROCK_SPIN),
    size,
    radius: ROCK_RADIUS[size],
    shape: makeShape(ROCK_RADIUS[size]),
  };
}

// Draws a 1-pixel-wide line between two points using Bresenham's algorithm: it
// walks from one end to the other one pixel at a time, always picking the pixel
// nearest the true line. That gives the stepped, crisp edges of pixel art
// instead of the smoothed line canvas would draw by default.
function plotLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const stepX = x0 < x1 ? 1 : -1;
  const stepY = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    ctx.fillRect(x, y, 1, 1);
    if (x === x1 && y === y1) break;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += stepX;
    }
    if (doubled <= dx) {
      error += dx;
      y += stepY;
    }
  }
}

// Fills the inside of a polygon with whole pixels (no smoothing), using the
// current fillStyle. It walks down the shape one row of pixels at a time: for
// each row, find where the polygon's edges cross it, then paint between each
// pair of crossings (left edge to right edge). Canvas's own fill() would blur
// the edges, leaving faint halos the stars could show through.
function fillPolygon(ctx: CanvasRenderingContext2D, points: number[][]) {
  const ys = points.map(([, y]) => y);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  for (let y = top; y <= bottom; y++) {
    const crossings: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[(i + 1) % points.length];
      // This edge crosses the row if one end is on or above it and the other
      // is below it (which also avoids counting a shared corner twice).
      if (y0 <= y !== y1 <= y) {
        crossings.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    crossings.sort((a, b) => a - b);
    // Crossings come in pairs: into the shape, then back out.
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const left = Math.ceil(crossings[i]);
      const right = Math.floor(crossings[i + 1]);
      if (right >= left) ctx.fillRect(left, y, right - left + 1, 1);
    }
  }
}

export function startEngine(
  canvas: HTMLCanvasElement,
  palette: Palette,
  hooks: EngineHooks,
): Engine {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { stop() {} };

  // Keys currently held down. The loop reads this each frame, which is what
  // lets you turn, thrust and fire all at once.
  const held = new Set<string>();
  const isHeld = (codes: string[]) => codes.some((code) => held.has(code));

  // The ship starts in the middle, standing still, pointing up.
  const ship = {
    x: canvas.width / 2,
    y: canvas.height / 2,
    angle: 0, // radians; 0 = up, positive = clockwise
    vx: 0,
    vy: 0,
    cooldown: 0, // seconds until it may fire again
  };
  const bullets: Bullet[] = [];
  const rocks: Rock[] = [];
  const debris: Debris[] = [];
  let thrusting = false;

  // --- The state of the game itself ---
  let score = 0;
  let lives = STARTING_LIVES;
  let level = 1;
  // False from the moment the ship is hit until it respawns (or for good, once
  // the last life is gone).
  let alive = true;
  // Seconds of "can't be hit" left after respawning. The ship blinks meanwhile.
  let invulnerable = 0;
  let respawnTimer = 0; // counts down while the ship is wrecked
  let gameOverTimer = 0; // counts down after the last life is lost
  let over = false; // true once the game-over callback has fired
  // Counts down while the field is empty; at zero the next wave appears.
  let waveTimer = WAVE_DELAY;

  const notify = () => hooks.onChange({ score, lives, level });

  // Fills the field with large rocks, each placed at a random spot that's a safe
  // distance from the ship. Each level brings one more rock than the last.
  function spawnWave() {
    // Restart the calm-before-the-next-wave countdown for when this one's cleared.
    waveTimer = WAVE_DELAY;
    const count = Math.min(WAVE_SIZE + level - 1, MAX_WAVE_SIZE);
    for (let i = 0; i < count; i++) {
      let x = 0;
      let y = 0;
      // Try random spots until one is far enough from the ship (with a cap on
      // tries, so a tiny window can never trap this in a loop).
      for (let attempt = 0; attempt < 30; attempt++) {
        x = random(0, canvas.width);
        y = random(0, canvas.height);
        const away = Math.hypot(
          wrappedGap(x, ship.x, canvas.width),
          wrappedGap(y, ship.y, canvas.height),
        );
        if (away >= SAFE_DISTANCE) break;
      }
      rocks.push(makeRock(3, x, y));
    }
  }
  spawnWave();

  // A bullet hit this rock: remove it, and if it was big enough, leave two
  // smaller rocks behind. Each piece heads off its own way, plus half of the
  // parent's motion so the break feels like it carries momentum.
  function breakRock(index: number) {
    const [rock] = rocks.splice(index, 1);
    score += POINTS[rock.size];
    notify();
    if (rock.size === 1) return;
    const smaller = (rock.size - 1) as RockSize;
    for (let i = 0; i < 2; i++) {
      rocks.push(
        makeRock(smaller, rock.x, rock.y, rock.vx * 0.5, rock.vy * 0.5),
      );
    }
  }

  // The ship was hit by a rock: it breaks into three loose lines (one per edge
  // of the triangle) that fly outward and tumble, and a life is lost.
  function killShip() {
    alive = false;
    thrusting = false;
    lives -= 1;
    const corners = SHIP_POINTS.map(([x, y]) => shipPoint(x, y));
    for (let i = 0; i < corners.length; i++) {
      const [ax, ay] = corners[i];
      const [bx, by] = corners[(i + 1) % corners.length];
      // This edge's midpoint, and the direction from the ship's center to it:
      // that's the way the piece flies off.
      const midX = (ax + bx) / 2;
      const midY = (ay + by) / 2;
      const away = Math.atan2(midY - ship.y, midX - ship.x);
      const speed = random(15, 35);
      debris.push({
        x: midX,
        y: midY,
        vx: Math.cos(away) * speed + ship.vx * 0.5,
        vy: Math.sin(away) * speed + ship.vy * 0.5,
        angle: Math.atan2(by - ay, bx - ax),
        spin: random(-3, 3),
        length: Math.hypot(bx - ax, by - ay),
        life: DEBRIS_LIFE,
      });
    }
    // Either come back after a pause, or (no lives left) head for game over.
    if (lives > 0) respawnTimer = RESPAWN_DELAY;
    else gameOverTimer = GAME_OVER_DELAY;
    notify();
  }

  // True when no rock is near the middle of the screen, where the ship returns.
  function centerIsClear() {
    return rocks.every(
      (rock) =>
        Math.hypot(
          wrappedGap(rock.x, canvas.width / 2, canvas.width),
          wrappedGap(rock.y, canvas.height / 2, canvas.height),
        ) >
        rock.radius + RESPAWN_CLEARANCE,
    );
  }

  // Puts the ship back in the middle, still and pointing up, protected for a
  // few seconds.
  function respawnShip() {
    ship.x = canvas.width / 2;
    ship.y = canvas.height / 2;
    ship.angle = 0;
    ship.vx = 0;
    ship.vy = 0;
    ship.cooldown = 0;
    alive = true;
    invulnerable = INVULNERABLE_TIME;
  }

  let frameId = 0;
  let stopped = false;
  let lastTime = performance.now();

  function onKeyDown(event: KeyboardEvent) {
    // Leave browser/OS shortcuts (Cmd+R, Ctrl+W ...) alone.
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (!GAME_KEYS.has(event.code)) return;
    // After game over the keys belong to the page again: Space and Enter must
    // be free to press the "Play again" button.
    if (over) return;
    // Stops Space and the arrows from scrolling the page or clicking a button.
    event.preventDefault();
    held.add(event.code);
  }
  function onKeyUp(event: KeyboardEvent) {
    held.delete(event.code);
  }
  // If the window loses focus mid-keypress, the keyup never arrives and the ship
  // would keep turning forever. Forget all keys instead.
  function onBlur() {
    held.clear();
  }

  function update(dt: number) {
    invulnerable = Math.max(0, invulnerable - dt);

    // Everything the ship does (turning, thrusting, firing) only happens while
    // it's alive. A wrecked ship is handled in the `else` below.
    if (alive) {
      // Turning: clockwise is positive.
      if (isHeld(LEFT_KEYS)) ship.angle -= TURN_SPEED * dt;
      if (isHeld(RIGHT_KEYS)) ship.angle += TURN_SPEED * dt;

      // The direction the nose points, as a unit vector. With 0 = up, that's
      // (sin, -cos): angle 0 gives (0, -1), which is up on a canvas.
      const dirX = Math.sin(ship.angle);
      const dirY = -Math.cos(ship.angle);

      thrusting = isHeld(THRUST_KEYS);
      if (thrusting) {
        ship.vx += dirX * THRUST * dt;
        ship.vy += dirY * THRUST * dt;
      }
      // Drag: shrink the speed by a fraction each frame. Math.exp makes this the
      // same at any frame rate (a plain `* 0.99` would depend on the frame rate).
      const drag = Math.exp(-DRAG * dt);
      ship.vx *= drag;
      ship.vy *= drag;
      // Cap the speed without changing the direction.
      const speed = Math.hypot(ship.vx, ship.vy);
      if (speed > MAX_SPEED) {
        ship.vx *= MAX_SPEED / speed;
        ship.vy *= MAX_SPEED / speed;
      }

      ship.x = wrap(ship.x + ship.vx * dt, canvas.width);
      ship.y = wrap(ship.y + ship.vy * dt, canvas.height);

      // Firing: spawn a bullet at the nose, flying the way the nose points.
      ship.cooldown = Math.max(0, ship.cooldown - dt);
      if (
        isHeld(FIRE_KEYS) &&
        ship.cooldown === 0 &&
        bullets.length < MAX_BULLETS
      ) {
        ship.cooldown = FIRE_COOLDOWN;
        const noseDistance = -SHIP_POINTS[0][1];
        bullets.push({
          x: ship.x + dirX * noseDistance,
          y: ship.y + dirY * noseDistance,
          vx: dirX * BULLET_SPEED,
          vy: dirY * BULLET_SPEED,
          life: BULLET_LIFE,
        });
      }
    } else {
      // The ship is wrecked. With lives left, wait a moment and then come back
      // once the middle of the screen is clear of rocks (or after a maximum
      // wait, since the new ship is protected anyway). With none left, count
      // down to game over.
      if (lives > 0) {
        respawnTimer -= dt;
        if (
          respawnTimer <= 0 &&
          (centerIsClear() || respawnTimer < -MAX_RESPAWN_WAIT)
        ) {
          respawnShip();
        }
      } else if (!over) {
        gameOverTimer -= dt;
        if (gameOverTimer <= 0) {
          over = true;
          held.clear();
          hooks.onGameOver(score);
        }
      }
    }

    // Move bullets (they wrap too) and drop the ones that have expired.
    for (let i = bullets.length - 1; i >= 0; i--) {
      const bullet = bullets[i];
      bullet.life -= dt;
      if (bullet.life <= 0) {
        bullets.splice(i, 1);
        continue;
      }
      bullet.x = wrap(bullet.x + bullet.vx * dt, canvas.width);
      bullet.y = wrap(bullet.y + bullet.vy * dt, canvas.height);
    }

    // Rocks drift, spin and wrap around the edges, just like the ship.
    for (const rock of rocks) {
      rock.x = wrap(rock.x + rock.vx * dt, canvas.width);
      rock.y = wrap(rock.y + rock.vy * dt, canvas.height);
      rock.angle += rock.spin * dt;
    }

    // The wreckage tumbles away and disappears.
    for (let i = debris.length - 1; i >= 0; i--) {
      const piece = debris[i];
      piece.life -= dt;
      if (piece.life <= 0) {
        debris.splice(i, 1);
        continue;
      }
      piece.x = wrap(piece.x + piece.vx * dt, canvas.width);
      piece.y = wrap(piece.y + piece.vy * dt, canvas.height);
      piece.angle += piece.spin * dt;
    }

    // The ship hitting a rock. Both are circles, so they touch when the distance
    // between their centers is less than the two radii added together. Skipped
    // while the ship is wrecked or still protected after respawning.
    if (
      alive &&
      invulnerable === 0 &&
      rocks.some(
        (rock) =>
          Math.hypot(
            wrappedGap(ship.x, rock.x, canvas.width),
            wrappedGap(ship.y, rock.y, canvas.height),
          ) <=
          rock.radius * ROCK_HIT_SCALE + SHIP_RADIUS,
      )
    ) {
      killShip();
    }

    // Bullet hits. A bullet is a point, so it hits when it's within a rock's
    // radius of the rock's center. Walking the bullets backwards lets us remove
    // one mid-loop without skipping the next.
    for (let b = bullets.length - 1; b >= 0; b--) {
      const bullet = bullets[b];
      const hit = rocks.findIndex(
        (rock) =>
          Math.hypot(
            wrappedGap(bullet.x, rock.x, canvas.width),
            wrappedGap(bullet.y, rock.y, canvas.height),
          ) <= rock.radius,
      );
      if (hit === -1) continue;
      bullets.splice(b, 1);
      breakRock(hit);
    }

    // When the field is clear, wait a moment and bring in a bigger wave. (Not
    // after game over: nobody's there to play it.)
    if (rocks.length === 0 && !over) {
      waveTimer -= dt;
      if (waveTimer <= 0) {
        level += 1;
        spawnWave(); // also restarts the wave countdown
        notify();
      }
    }
  }

  // Turns a point in the ship's own coordinates into a whole-pixel canvas point:
  // rotate by the ship's angle, move to its position, snap to the pixel grid.
  function shipPoint(localX: number, localY: number): [number, number] {
    const cos = Math.cos(ship.angle);
    const sin = Math.sin(ship.angle);
    return [
      Math.round(ship.x + localX * cos - localY * sin),
      Math.round(ship.y + localX * sin + localY * cos),
    ];
  }

  // Draws one rock: first filled solid with the backdrop color (so the stars
  // behind it don't show through), then outlined in the light color. A rock near
  // an edge is also drawn shifted a whole screen over (left/right/up/down), so
  // as it crosses the edge half of it shows on each side, instead of popping
  // from one side to the other.
  function drawRock(rock: Rock) {
    const cos = Math.cos(rock.angle);
    const sin = Math.sin(rock.angle);
    const width = canvas.width;
    const height = canvas.height;
    const reach = rock.radius * 1.2; // shapes poke out to about 110% of radius
    for (const offsetX of [-width, 0, width]) {
      for (const offsetY of [-height, 0, height]) {
        const centerX = rock.x + offsetX;
        const centerY = rock.y + offsetY;
        // Skip copies that are entirely off-screen.
        if (centerX < -reach || centerX > width + reach) continue;
        if (centerY < -reach || centerY > height + reach) continue;
        const points = rock.shape.map(([px, py]) => [
          Math.round(centerX + px * cos - py * sin),
          Math.round(centerY + px * sin + py * cos),
        ]);
        // Fill first, then the outline on top. (Switching the fill color back
        // and forth per rock is cheap; there are only a handful on screen.)
        ctx!.fillStyle = palette.bg;
        fillPolygon(ctx!, points);
        ctx!.fillStyle = palette.ink;
        for (let i = 0; i < points.length; i++) {
          const [x0, y0] = points[i];
          const [x1, y1] = points[(i + 1) % points.length];
          plotLine(ctx!, x0, y0, x1, y1);
        }
      }
    }
  }

  function draw() {
    ctx!.clearRect(0, 0, canvas.width, canvas.height);

    // Rocks first, so the ship and bullets draw on top of them.
    ctx!.fillStyle = palette.ink;
    for (const rock of rocks) drawRock(rock);

    ctx!.fillStyle = palette.accent;

    // The wreckage: each piece is a short line centered on its position. In its
    // last 0.4 seconds it flickers on and off before vanishing.
    for (const piece of debris) {
      if (piece.life < 0.4 && Math.floor(piece.life * 20) % 2 === 0) continue;
      const half = piece.length / 2;
      const offsetX = Math.cos(piece.angle) * half;
      const offsetY = Math.sin(piece.angle) * half;
      plotLine(
        ctx!,
        Math.round(piece.x - offsetX),
        Math.round(piece.y - offsetY),
        Math.round(piece.x + offsetX),
        Math.round(piece.y + offsetY),
      );
    }

    // The ship: three lines in the accent color. Not drawn while wrecked, and
    // while protected after respawning it blinks (visible every other 0.1s).
    const shipVisible =
      alive && (invulnerable === 0 || Math.floor(invulnerable * 10) % 2 === 0);
    if (shipVisible) {
      const points = SHIP_POINTS.map(([x, y]) => shipPoint(x, y));
      for (let i = 0; i < points.length; i++) {
        const [x0, y0] = points[i];
        const [x1, y1] = points[(i + 1) % points.length];
        plotLine(ctx!, x0, y0, x1, y1);
      }
    }

    // Engine flame: a short line out the back that flickers between two lengths.
    if (thrusting && shipVisible) {
      const flicker = Math.floor(performance.now() / 60) % 2 === 0 ? 3 : 5;
      const [fx0, fy0] = shipPoint(0, 5);
      const [fx1, fy1] = shipPoint(0, 5 + flicker);
      plotLine(ctx!, fx0, fy0, fx1, fy1);
    }

    // Bullets: single light pixels.
    ctx!.fillStyle = palette.ink;
    for (const bullet of bullets) {
      ctx!.fillRect(Math.round(bullet.x), Math.round(bullet.y), 1, 1);
    }
  }

  function tick(now: number) {
    if (stopped) return;
    // Seconds since the last frame, capped so a long pause (a background tab)
    // can't make everything jump a huge distance in one step.
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    update(dt);
    draw();
    frameId = requestAnimationFrame(tick);
  }

  // Tell the page the starting score, lives and level so it can show them.
  notify();

  // Capture phase so the game sees keys before anything else can swallow them.
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("keyup", onKeyUp, true);
  window.addEventListener("blur", onBlur);
  frameId = requestAnimationFrame(tick);

  return {
    // Stops the loop and removes every listener. The last frame is left on the
    // canvas on purpose, so it fades out along with the rest of the overlay.
    stop() {
      stopped = true;
      cancelAnimationFrame(frameId);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", onBlur);
    },
  };
}

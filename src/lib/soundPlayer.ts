// soundPlayer.ts — plays the button click. Loaded on demand by sounds.ts, so
// Howler (the audio library, about 10 kB) is only downloaded when button sounds
// are on.
//
// The sound is "halo-soft" from Button Sounds by Josh Comeau (MIT, see
// public/sounds/NOTICE.txt). One MP3 holds several recordings of the same click,
// laid out the same way in every file (documented at
// github.com/joshwcomeau/button-sounds/blob/main/docs/raw-audio-files.md):
//   - 1000ms of silence first;
//   - "down" (press) recordings start every second (1000ms, 2000ms ...) and last
//     about 200ms;
//   - each "up" (release) recording follows its press at +200ms and lasts about
//     800ms.
// halo-soft has 6 pairs. A random pair member is picked on each click, so
// repeated clicks don't sound identical. The volume is the package's default.
import { Howl, Howler } from "howler";

const FILE = "/sounds/halo-soft.mp3";
const PAIRS = 6;
const VOLUME = 0.5;

const SPRITE: Record<string, [number, number]> = {};
for (let n = 1; n <= PAIRS; n++) {
  SPRITE[`down${n}`] = [n * 1000, 190];
  SPRITE[`up${n}`] = [n * 1000 + 200, 790];
}

let howl: Howl | null = null;

// Creates the player, which starts downloading the file.
export function loadSound() {
  howl ??= new Howl({
    src: [FILE],
    format: ["mp3"],
    sprite: SPRITE,
    html5: false,
  });
  return howl;
}

function play(kind: "down" | "up") {
  const sound = loadSound();
  // Browsers keep audio suspended until a user gesture; a mouse press is one, so
  // wake it here so even the very first click is heard.
  if (Howler.ctx?.state === "suspended") void Howler.ctx.resume();
  const id = sound.play(`${kind}${1 + Math.floor(Math.random() * PAIRS)}`);
  sound.volume(VOLUME, id);
}

export const playPress = () => play("down");
export const playRelease = () => play("up");

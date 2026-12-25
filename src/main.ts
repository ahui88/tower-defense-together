// MAIN: puts the pieces together. Input becomes commands, the match runs in ticks,
// and the stage draws whatever the match looks like now.

import { CELL, FIELD, TICKS_PER_SECOND, TOWER_KINDS, type TowerKind } from "./config/gameData";
import { FixedTickLoop } from "./core/gameLoop";
import { Match } from "./sim/match";
import { GATE_CELLS, traceRoute } from "./sim/paths";
import type { Command } from "./sim/sim";
import { fitField, toGround, toScreen, worldX, worldZ, type CameraView } from "./view/cameraMath";
import { Stage, type Ghost } from "./view/stage";
import { Hud, REFUSALS } from "./ui/hud";
import { directionOf, snap, wallBetween, type Direction, type Spot } from "./ui/placing";

const ME = 0;
const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const hudRoot = document.querySelector<HTMLElement>("#hud")!;

let stage: Stage;
try {
  stage = new Stage(canvas);
} catch (error) {
  hudRoot.textContent = "This game needs WebGL, which your browser has switched off or doesn't support.";
  throw error;
}

let match = new Match();
let speed = 1;
let isPlaying = false;
let isPaused = false;
let endShown = false;

let picked: TowerKind | null = null;
let selected = 0;
/** Where the tower in your hand would go. */
let spot: Spot | null = null;
/** Where a wall drag began. */
let wallStart: Spot | null = null;
/** Fixed by the second tower, so a crooked drag doesn't leave stray ones behind. */
let wallDirection: Direction | null = null;
/** Placed during this drag, so a refused spot isn't tried on every mouse move. */
let wallDone = new Set<string>();
let mouse = { x: 0, y: 0, isInside: false };

const hud = new Hud(hudRoot, {
  pick, call, upgrade, sell, toggleSpeed, togglePause, start,
  deselect: () => { selected = 0; },
});

const send = (command: Command) => match.send(command);

// ── What the player can do ───────────────────────────────────────────────────

function start(): void {
  match = new Match();
  stage.clear();
  isPlaying = true;
  isPaused = false;
  endShown = false;
  selected = 0;
  drop();
  hud.showStart(false);
  hud.showEnd(null);
}

function pick(kind: TowerKind): void {
  if (!isPlaying || isPaused || match.sim.isOver) return;
  const wasPicked = picked === kind;
  drop();
  selected = 0;
  if (!wasPicked) {
    picked = kind;
    if (mouse.isInside) aimAt(mouse.x, mouse.y);
  }
}

function drop(): void {
  picked = null;
  spot = null;
  wallStart = null;
}

function call(): void {
  if (!isPlaying || isPaused) return;
  const refusal = match.sim.whyNotCall();
  if (refusal) hud.toast(REFUSALS[refusal]);
  else send({ type: "callWave", player: ME });
}

function upgrade(): void {
  if (!selected || isPaused) return;
  const refusal = match.sim.whyNotUpgrade(ME, selected);
  if (refusal) hud.toast(REFUSALS[refusal]);
  else send({ type: "upgrade", player: ME, id: selected });
}

function sell(): void {
  if (!selected || isPaused || match.sim.whyNotSell(ME, selected)) return;
  send({ type: "sell", player: ME, id: selected });
  selected = 0;
}

function place(at: Spot, isQuiet: boolean): void {
  if (!picked) return;
  const refusal = match.sim.whyNotBuild(ME, picked, at.x, at.y);
  if (!refusal) send({ type: "build", player: ME, kind: picked, x: at.x, y: at.y });
  else if (!isQuiet) hud.toast(REFUSALS[refusal]);
}

function toggleSpeed(): void {
  speed = speed === 1 ? 2 : 1;
}

function togglePause(): void {
  if (!isPlaying || match.sim.isOver) return;
  isPaused = !isPaused;
  wallStart = null;
  hud.showPaused(isPaused);
}

// ── Camera ───────────────────────────────────────────────────────────────────

let fitted: CameraView;
let view: CameraView;
let zoom = 1; // 1 = the whole field, smaller = closer

function resize(): void {
  stage.resize();
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  const top = hudRoot.querySelector(".top")!.getBoundingClientRect().bottom + 22;
  const bottom = height - hudRoot.querySelector(".bottom")!.getBoundingClientRect().top + 6;
  const before = view as CameraView | undefined;
  fitted = fitField(width, height, top, bottom);
  view = { ...fitted, distance: fitted.distance * zoom };
  if (before && zoom < 1) {
    view.x = before.x;
    view.z = before.z;
    slide(0, 0); // back inside the field if needed
  }
}

function zoomBy(factor: number): void {
  zoom = Math.max(0.35, Math.min(1, zoom * factor));
  view.distance = fitted.distance * zoom;
  slide(0, 0);
}

/** Moves the camera by meters to the right and up the screen. */
function slide(right: number, up: number): void {
  const x = view.x + right * Math.cos(view.yaw) + up * Math.sin(view.yaw);
  const z = view.z - right * Math.sin(view.yaw) + up * Math.cos(view.yaw);
  const roomX = (FIELD.width / 2) * (1 - zoom);
  const roomZ = (FIELD.length / 2) * (1 - zoom);
  view.x = Math.max(fitted.x - roomX, Math.min(fitted.x + roomX, x));
  view.z = Math.max(fitted.z - roomZ, Math.min(fitted.z + roomZ, z));
}

// ── Mouse and touch ──────────────────────────────────────────────────────────

/** Field position under a pixel, in field units. */
function fieldAt(px: number, py: number, height = 0): { x: number; y: number } {
  const ground = toGround(view, px, py, height);
  return { x: (ground.x + FIELD.width / 2) * CELL, y: (FIELD.length / 2 - ground.z) * CELL };
}

function aimAt(px: number, py: number): void {
  const at = fieldAt(px, py);
  spot = snap(at.x, at.y);
}

function selectAt(px: number, py: number): void {
  // Towers stand up from the ground, so try at roof height first.
  for (const height of [0.8, 0]) {
    const at = fieldAt(px, py, height);
    const tower = match.sim.towerAt(at.x / CELL, at.y / CELL);
    if (tower) {
      selected = tower.id;
      return;
    }
  }
  selected = 0;
}

function continueWall(): void {
  if (!wallStart || !spot) return;
  const direction = wallDirection ?? directionOf(wallStart, spot);
  const wall = wallBetween(wallStart, spot, direction);
  if (wall.length > 1) wallDirection = direction;
  for (const at of wall) {
    const key = `${at.x},${at.y}`;
    if (wallDone.has(key)) continue;
    wallDone.add(key);
    place(at, wallDone.size > 1);
  }
}

const fingers = new Map<number, { x: number; y: number }>();
let travelled = 0;
let wasPinch = false;

canvas.addEventListener("pointerdown", (event) => {
  if (!isPlaying || isPaused || match.sim.isOver) return;
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch { /* a pointer that is already gone */ }
  if (event.pointerType !== "touch") {
    mouse = { x: event.clientX, y: event.clientY, isInside: true };
    if (event.button === 2) {
      drop();
      selected = 0;
    } else if (event.button === 0) {
      if (!picked) return selectAt(event.clientX, event.clientY);
      aimAt(event.clientX, event.clientY);
      if (!spot) return;
      wallStart = spot;
      wallDirection = null;
      wallDone = new Set();
      continueWall();
    }
    return;
  }
  mouse.isInside = false;
  if (fingers.size === 0) {
    travelled = 0;
    wasPinch = false;
  }
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (fingers.size > 1) wasPinch = true;
});

canvas.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "touch") {
    mouse = { x: event.clientX, y: event.clientY, isInside: true };
    // Browsers report a second button as a move, not as a new press.
    if (wallStart && event.buttons & 2) drop();
    if (picked) aimAt(event.clientX, event.clientY);
    continueWall();
    return;
  }
  const finger = fingers.get(event.pointerId);
  if (!finger) return;
  const dx = event.clientX - finger.x;
  const dy = event.clientY - finger.y;
  if (fingers.size === 2) {
    const other = [...fingers].find(([id]) => id !== event.pointerId)![1];
    const before = Math.hypot(finger.x - other.x, finger.y - other.y);
    const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
    if (after > 1) zoomBy(before / after);
  }
  finger.x = event.clientX;
  finger.y = event.clientY;
  travelled += Math.abs(dx) + Math.abs(dy);
  if (travelled > 12) {
    const metersPerPixel = (view.distance * 0.62) / view.height;
    slide((-dx * metersPerPixel) / fingers.size, (dy * metersPerPixel) / fingers.size);
  }
});

const release = (event: PointerEvent) => {
  wallStart = null;
  if (event.pointerType !== "touch" || !fingers.delete(event.pointerId)) return;
  if (event.type !== "pointerup" || travelled > 12 || wasPinch || isPaused) return;
  if (!picked) return selectAt(event.clientX, event.clientY);
  // First tap shows it, a second tap on the same place builds it.
  const before = spot;
  aimAt(event.clientX, event.clientY);
  if (before && spot && Math.abs(before.x - spot.x) <= 1 && Math.abs(before.y - spot.y) <= 1) {
    place(before, false);
    spot = null;
  }
};
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
canvas.addEventListener("pointerleave", (event) => {
  if (event.pointerType === "touch") return;
  mouse.isInside = false;
  if (!wallStart) spot = null;
});
window.addEventListener("contextmenu", (event) => event.preventDefault());
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  zoomBy(Math.exp(Math.sign(event.deltaY) * Math.min(60, Math.abs(event.deltaY)) * 0.002));
}, { passive: false });

// ── Keyboard ─────────────────────────────────────────────────────────────────

const held = new Set<string>();
window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === "Space" || event.code.startsWith("Arrow")) event.preventDefault();
  held.add(event.code);
  if (event.repeat) return;
  if (!isPlaying || match.sim.isOver) {
    if (event.code === "Enter" && !(event.target instanceof HTMLButtonElement)) start();
    return;
  }
  const digit = /^(?:Digit|Numpad)([1-3])$/.exec(event.code);
  if (digit) return pick(TOWER_KINDS[Number(digit[1]) - 1]!);
  switch (event.code) {
    case "Space": return call();
    case "KeyU": return upgrade();
    case "KeyX": case "Delete": return sell();
    case "KeyF": return toggleSpeed();
    case "KeyP": return togglePause();
    case "Escape":
      if (isPaused) togglePause();
      else if (picked) drop();
      else if (selected) selected = 0;
      else togglePause();
  }
});
window.addEventListener("keyup", (event) => held.delete(event.code));
window.addEventListener("blur", () => {
  held.clear();
  wallStart = null;
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && isPlaying && !isPaused && !match.sim.isBetweenWaves) togglePause();
});

function moveCamera(seconds: number): void {
  const any = (...codes: string[]) => (codes.some((c) => held.has(c)) ? 1 : 0);
  let right = any("KeyD", "ArrowRight") - any("KeyA", "ArrowLeft");
  let up = any("KeyW", "ArrowUp") - any("KeyS", "ArrowDown");
  // Pushing against the edge of the screen only matters when zoomed in.
  if (mouse.isInside && zoom < 0.98 && !wallStart) {
    const edge = 14;
    if (mouse.x < edge) right -= 1;
    if (mouse.x > window.innerWidth - edge) right += 1;
    if (mouse.y < edge) up += 1;
    if (mouse.y > window.innerHeight - edge) up -= 1;
  }
  if (right || up) slide(right * seconds * 18, up * seconds * 18);
}

// ── The loop ─────────────────────────────────────────────────────────────────

const loop = new FixedTickLoop({
  tickRate: TICKS_PER_SECOND,
  maxTicksPerFrame: 8,
  onTick: () => {
    match.step();
    const { events } = match.sim;
    stage.notice(events);
    for (const event of events) {
      if (event.type === "kill") {
        const at = toScreen(view, worldX(event.x), 1, worldZ(event.y));
        hud.float(`+${event.gold}`, at.x, at.y);
      } else if (event.type === "waveStart") {
        hud.toast(`Wave ${event.wave}${event.bonus ? ` · +${event.bonus} gold for calling early` : ""}`);
      } else if (event.type === "waveClear") {
        hud.toast(`Wave ${event.wave} cleared · +${event.bonus} gold`);
      }
    }
  },
});

/** Working out a new route takes a moment, so only do it when something changed. */
let ghostKey = "";
let ghost: Ghost | null = null;
function updateGhost(): void {
  const { sim } = match;
  if (!picked || !spot || isPaused || sim.isOver) {
    ghost = null;
    ghostKey = "";
    hud.hint(null);
    return;
  }
  const refusal = sim.whyNotBuild(ME, picked, spot.x, spot.y);
  const key = [picked, spot.x, spot.y, refusal, sim.towers.length, sim.routeLength].join();
  if (key !== ghostKey) {
    ghostKey = key;
    let newRoute: number[] | null = null;
    let longer = 0;
    if (!refusal || refusal === "gold") {
      const distance = sim.distancesWith(spot.x, spot.y);
      longer = Math.round(distance[GATE_CELLS[0]!]! / 10) - sim.routeLength;
      if (longer > 0) newRoute = traceRoute(sim.blockedWith(spot.x, spot.y), distance);
    }
    ghost = { kind: picked, x: spot.x, y: spot.y, isAllowed: !refusal, newRoute };
    hintText = refusal ? REFUSALS[refusal] : longer > 0 ? `Path +${longer}` : null;
  }
  const below = toScreen(view, worldX((spot.x + 1) * CELL), 0, worldZ((spot.y + 1) * CELL));
  hud.hint(hintText, !!refusal, below.x, below.y + (24 * 30) / view.distance + 12);
}
let hintText: string | null = null;

let last = performance.now();
let alpha = 0;
function frame(now: number): void {
  const seconds = Math.min(0.25, Math.max(0, (now - last) / 1000));
  last = now;
  if (isPlaying && !isPaused) alpha = loop.advance(seconds * speed);
  const { sim } = match;
  if (selected && !sim.towers.some((t) => t.id === selected)) selected = 0;
  if (!isPaused) moveCamera(seconds);
  updateGhost();
  hud.update(sim, picked, sim.towers.find((t) => t.id === selected), speed);
  stage.draw(sim, view, sim.isOver ? 1 : alpha, isPaused ? 0 : seconds, ghost, selected);
  if (sim.isOver && !endShown) {
    endShown = true;
    selected = 0;
    drop();
    hud.showEnd(sim);
  }
}

hud.update(match.sim, null, undefined, speed);
resize();
window.addEventListener("resize", resize);
stage.engine.runRenderLoop(() => frame(performance.now()));

/** For the browser tests in scripts/. */
Object.assign(window, {
  game: {
    get sim() { return match.sim; },
    get match() { return match; },
    stage,
    screenOf: (x: number, y: number) => toScreen(view, worldX(x * CELL), 0, worldZ(y * CELL)),
    get speed() { return speed; },
    set speed(value: number) { speed = value; },
    get zoom() { return zoom; },
    get isPaused() { return isPaused; },
  },
});

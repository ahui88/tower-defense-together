// PICK: which tower is under the pointer. Towers stand up from the ground, so we follow the
// line of sight down from above and take the first tower it runs into.

import type { TowerKind } from "../config/gameData";
import { TOWER_SIZE, type Sim, type Tower } from "../sim/sim";
import { toGround, toScreen, type CameraView } from "./cameraMath";

/** How tall each level is drawn, in cells: the building, and with the people or the ice on top. */
const HEIGHT: Record<TowerKind, [walls: number, top: number][]> = {
  bolt: [[1.05, 1.6], [1.25, 1.8], [1.5, 2.0], [1.7, 2.2]],
  cannon: [[0.6, 1.1], [0.75, 1.25], [0.9, 1.45]],
  mage: [[0.95, 1.8], [1.1, 1.95], [1.25, 2.1], [1.35, 2.2]],
  wall: [[0.75, 0.75]],
};
/** Where someone on its roof stands. */
export const roofOf = (kind: TowerKind, level: number) => HEIGHT[kind][level - 1]![0];

/** Half the width of the building, and of what stands on it. The ground around it is free. */
const WALLS: Record<TowerKind, number> = { bolt: 0.8, cannon: 0.8, mage: 0.55, wall: 1 };
const CREW = 0.45;

const TALLEST = 2.2;
const STEP = 0.05;

export function towerUnder(sim: Sim, view: CameraView, px: number, py: number): Tower | undefined {
  const { width, length } = sim.field;
  for (let i = Math.round(TALLEST / STEP); i >= 0; i--) {
    const height = i * STEP;
    const ground = toGround(view, px, py, height);
    const [x, y] = [ground.x + width / 2, length / 2 - ground.z];
    const tower = sim.towerAt(x, y);
    if (!tower) continue;
    if (height === 0) return tower; // its own ground counts too
    const [walls, top] = HEIGHT[tower.kind][tower.level - 1]!;
    const half = height <= walls ? WALLS[tower.kind] : height <= top ? CREW : 0;
    const middle = TOWER_SIZE / 2;
    if (Math.abs(x - tower.x - middle) <= half && Math.abs(y - tower.y - middle) <= half) return tower;
  }
  return undefined;
}

/** Whether the pointer is on a hero, a little generously because they are small. */
export function isOnHero(at: { x: number; y: number; z: number }, view: CameraView, px: number, py: number): boolean {
  const feet = toScreen(view, at.x, at.y, at.z);
  const head = toScreen(view, at.x, at.y + 1.6, at.z);
  const tall = Math.max(22, feet.y - head.y);
  return Math.abs(px - feet.x) < tall * 0.5 && py < feet.y + tall * 0.25 && py > feet.y - tall * 1.15;
}

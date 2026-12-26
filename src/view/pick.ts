// PICK: which tower is under the pointer. Towers stand up from the ground, so we follow the
// line of sight down from above and take the first tower it runs into.

import type { TowerKind } from "../config/gameData";
import type { Sim, Tower } from "../sim/sim";
import { toGround, type CameraView } from "./cameraMath";

/** How tall each level is, in cells, counting the people but not the thin tips. */
export const TOWER_HEIGHT: Record<TowerKind, number[]> = {
  bolt: [1.6, 1.8, 2.0, 2.2],
  cannon: [1.1, 1.25, 1.45],
  frost: [1.25, 1.5, 1.8],
};

const TALLEST = 3;
const STEP = 0.1;

export function towerUnder(sim: Sim, view: CameraView, px: number, py: number): Tower | undefined {
  const { width, length } = sim.field;
  for (let i = Math.round(TALLEST / STEP); i >= 0; i--) {
    const height = i * STEP;
    const at = toGround(view, px, py, height);
    const tower = sim.towerAt(at.x + width / 2, length / 2 - at.z);
    if (tower && TOWER_HEIGHT[tower.kind][tower.level - 1]! >= height) return tower;
  }
  return undefined;
}

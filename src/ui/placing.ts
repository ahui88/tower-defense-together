// PLACING: from a spot under the mouse to tower corners. No page access, so it's tested.

import { CELL, FIELD } from "../config/gameData";
import { TOWER_SIZE } from "../sim/sim";

export interface Spot {
  x: number;
  y: number;
}

/** The tower corner that puts its middle closest to a point (in field units), or null far outside. */
export function snap(unitsX: number, unitsY: number): Spot | null {
  const x = Math.round(unitsX / CELL - TOWER_SIZE / 2);
  const y = Math.round(unitsY / CELL - TOWER_SIZE / 2);
  const maxX = FIELD.width - TOWER_SIZE;
  const minY = FIELD.clearRows;
  const maxY = FIELD.length - FIELD.clearRows - TOWER_SIZE;
  const slack = 2;
  if (x < -slack || x > maxX + slack || y < minY - slack || y > maxY + slack) return null;
  return { x: Math.max(0, Math.min(maxX, x)), y: Math.max(minY, Math.min(maxY, y)) };
}

export type Direction = "across" | "along";

/** Which way a drag is heading. */
export const directionOf = (from: Spot, to: Spot): Direction =>
  Math.abs(to.x - from.x) >= Math.abs(to.y - from.y) ? "across" : "along";

/** A straight row of towers side by side, from where the drag began toward the mouse. */
export function wallBetween(from: Spot, to: Spot, direction = directionOf(from, to)): Spot[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const isAcross = direction === "across";
  const reach = isAcross ? dx : dy;
  const spots: Spot[] = [];
  for (let i = 0; i <= Math.trunc(Math.abs(reach) / TOWER_SIZE); i++) {
    const step = Math.sign(reach) * i * TOWER_SIZE;
    spots.push(isAcross ? { x: from.x + step, y: from.y } : { x: from.x, y: from.y + step });
  }
  return spots;
}

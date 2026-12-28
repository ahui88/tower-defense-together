// ─────────────────────────────────────────────────────────────────────────────
// PATHS: how every enemy knows the way, whatever maze you build.
//
// Instead of planning a route for each enemy, we measure once how far every cell
// is from the core, like water spreading backwards from it. An enemy then simply
// steps to the neighbor with the smallest number. One measurement serves
// hundreds of enemies, and it's only redone when a tower comes or goes.
// ─────────────────────────────────────────────────────────────────────────────

import { CELL } from "../config/gameData";
import type { Field, Way } from "../config/maps";

export const UNREACHABLE = 0x7fffffff;

/** A straight step costs 10 and a diagonal one 14 (10 × √2, as a whole number). */
export const STRAIGHT = 10;
export const DIAGONAL = 14;

export const cellAt = (field: Field, x: number, y: number) => y * field.width + x;
export const cellX = (field: Field, cell: number) => cell % field.width;
export const cellY = (field: Field, cell: number) => Math.trunc(cell / field.width);

/** A place on the field, in field units. */
export interface Spot {
  x: number;
  y: number;
}

export const centerOf = (field: Field, cell: number): Spot =>
  ({ x: cellX(field, cell) * CELL + CELL / 2, y: cellY(field, cell) * CELL + CELL / 2 });

/** The place on a way from where it is still `rest` to the core. */
export function spotOn({ points, left }: Way, rest: number): Spot {
  const next = Math.max(1, left.findIndex((l) => l <= rest));
  const [a, b] = [points[next - 1]!, points[next]!];
  const long = left[next - 1]! - left[next]!;
  const walked = left[next - 1]! - rest;
  return { x: a.x + Math.trunc(((b.x - a.x) * walked) / long), y: a.y + Math.trunc(((b.y - a.y) * walked) / long) };
}

/** Order matters: when two ways are equally short, the first one wins, on every computer. */
const STEPS = [
  [0, 1], [1, 0], [-1, 0], [0, -1],
  [1, 1], [-1, 1], [1, -1], [-1, -1],
] as const;

/** Calls `visit` for each cell you can step to. Never cuts a corner between two towers. */
function eachNeighbor(field: Field, blocked: Uint8Array, cell: number, visit: (next: number, cost: number) => void): void {
  const x = cell % field.width;
  const y = Math.trunc(cell / field.width);
  for (const [dx, dy] of STEPS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= field.width || ny >= field.length) continue;
    const next = cellAt(field, nx, ny);
    if (blocked[next]) continue;
    if (dx !== 0 && dy !== 0) {
      if (blocked[cellAt(field, nx, y)] || blocked[cellAt(field, x, ny)]) continue;
      visit(next, DIAGONAL);
    } else {
      visit(next, STRAIGHT);
    }
  }
}

/** Distance from every cell to the core, or to other cells (Dijkstra's algorithm, sorted into buckets by distance). */
export function measureDistances(field: Field, blocked: Uint8Array, to: readonly number[] = field.core): Int32Array {
  const distance = new Int32Array(blocked.length).fill(UNREACHABLE);
  const buckets: number[][] = [[]];
  for (const cell of to) {
    distance[cell] = 0;
    buckets[0]!.push(cell);
  }
  for (let d = 0; d < buckets.length; d++) {
    const bucket = buckets[d];
    if (!bucket) continue;
    for (const cell of bucket) {
      if (distance[cell] !== d) continue; // a shorter way was found meanwhile
      eachNeighbor(field, blocked, cell, (next, cost) => {
        const total = d + cost;
        if (total < distance[next]!) {
          distance[next] = total;
          (buckets[total] ??= []).push(next);
        }
      });
    }
  }
  return distance;
}

/** The next cell on the way there. The same cell, if there is no way. */
export function nextCell(field: Field, blocked: Uint8Array, distance: Int32Array, cell: number): number {
  let best = cell;
  let bestTotal = UNREACHABLE;
  eachNeighbor(field, blocked, cell, (next, cost) => {
    const there = distance[next]!;
    if (there !== UNREACHABLE && there + cost < bestTotal) {
      bestTotal = there + cost;
      best = next;
    }
  });
  return best;
}

/** The whole route from a player's gate, for drawing. */
export function traceRoute(field: Field, blocked: Uint8Array, distance: Int32Array, player = 0): number[] {
  let cell = field.gates[player]![0]!;
  const route = [cell];
  while (!field.core.includes(cell) && route.length <= blocked.length) {
    const next = nextCell(field, blocked, distance, cell);
    if (next === cell) break;
    route.push(next);
    cell = next;
  }
  return route;
}

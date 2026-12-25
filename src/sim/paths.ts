// ─────────────────────────────────────────────────────────────────────────────
// PATHS: how every enemy knows the way, whatever maze you build.
//
// Instead of planning a route for each enemy, we measure once how far every cell
// is from the core, like water spreading backwards from it. An enemy then simply
// steps to the neighbor with the smallest number. One measurement serves
// hundreds of enemies, and it's only redone when a tower comes or goes.
// ─────────────────────────────────────────────────────────────────────────────

import { FIELD } from "../config/gameData";

const W = FIELD.width;
const H = FIELD.length;
export const CELL_COUNT = W * H;
export const UNREACHABLE = 0x7fffffff;

/** A straight step costs 10 and a diagonal one 14 (10 × √2, as a whole number). */
export const STRAIGHT = 10;
export const DIAGONAL = 14;

export const cellAt = (x: number, y: number) => y * W + x;
export const cellX = (cell: number) => cell % W;
export const cellY = (cell: number) => Math.trunc(cell / W);

export const GATE_CELLS = FIELD.gateColumns.map((x) => cellAt(x, 0));
export const CORE_CELLS = FIELD.gateColumns.map((x) => cellAt(x, H - 1));

/** Order matters: when two ways are equally short, the first one wins, on every computer. */
const STEPS = [
  [0, 1], [1, 0], [-1, 0], [0, -1],
  [1, 1], [-1, 1], [1, -1], [-1, -1],
] as const;

/** Calls `visit` for each cell you can step to. Never cuts a corner between two towers. */
function eachNeighbor(blocked: Uint8Array, cell: number, visit: (next: number, cost: number) => void): void {
  const x = cellX(cell);
  const y = cellY(cell);
  for (const [dx, dy] of STEPS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const next = cellAt(nx, ny);
    if (blocked[next]) continue;
    if (dx !== 0 && dy !== 0) {
      if (blocked[cellAt(nx, y)] || blocked[cellAt(x, ny)]) continue;
      visit(next, DIAGONAL);
    } else {
      visit(next, STRAIGHT);
    }
  }
}

/** Distance from every cell to the core (Dijkstra's algorithm, sorted into buckets by distance). */
export function measureDistances(blocked: Uint8Array): Int32Array {
  const distance = new Int32Array(CELL_COUNT).fill(UNREACHABLE);
  const buckets: number[][] = [[]];
  for (const cell of CORE_CELLS) {
    distance[cell] = 0;
    buckets[0]!.push(cell);
  }
  for (let d = 0; d < buckets.length; d++) {
    const bucket = buckets[d];
    if (!bucket) continue;
    for (const cell of bucket) {
      if (distance[cell] !== d) continue; // a shorter way was found meanwhile
      eachNeighbor(blocked, cell, (next, cost) => {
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

/** The next cell on the way to the core. */
export function nextCell(blocked: Uint8Array, distance: Int32Array, cell: number): number {
  let best = cell;
  let bestTotal = UNREACHABLE;
  eachNeighbor(blocked, cell, (next, cost) => {
    const there = distance[next]!;
    if (there !== UNREACHABLE && there + cost < bestTotal) {
      bestTotal = there + cost;
      best = next;
    }
  });
  return best;
}

export const isCore = (cell: number) => CORE_CELLS.includes(cell);

/** The whole route from the gate, for drawing. */
export function traceRoute(blocked: Uint8Array, distance: Int32Array): number[] {
  let cell = GATE_CELLS[0]!;
  const route = [cell];
  while (!isCore(cell) && route.length <= CELL_COUNT) {
    const next = nextCell(blocked, distance, cell);
    if (next === cell) break;
    route.push(next);
    cell = next;
  }
  return route;
}

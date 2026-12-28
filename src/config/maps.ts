// ─────────────────────────────────────────────────────────────────────────────
// MAPS: the ground of every match.
//
// Fixed mazes have a road that never changes, drawn by listing its corners. You build on
// the grass beside it. On the open field, enemies walk on the grass and your towers are
// the maze. Every map also has a version for two, with a lane each and a shared end.
// ─────────────────────────────────────────────────────────────────────────────

import { CELL } from "./gameData";

export type MapId = "switchback" | "spiral" | "open";
export const MAP_IDS: MapId[] = ["switchback", "spiral", "open"];

export const MAX_PLAYERS = 2;

export interface MapData {
  name: string;
  about: string;
  /** Does the road stay the same whatever you build? */
  isFixed: boolean;
  /** Enemy health in percent, for one and for two players. Each map is balanced on its own. */
  health: number[];
  /** Flyer health in percent, on top of that: a longer flight gives your towers more time. */
  flyerHealth: number[];
}

export const MAPS: Record<MapId, MapData> = {
  switchback: { name: "Switchback", about: "The road is set. Find the best corners.", isFixed: true, health: [68, 68], flyerHealth: [180, 100] },
  spiral: { name: "Spiral", about: "A long, winding road. The middle sees it all.", isFixed: true, health: [80, 80], flyerHealth: [100, 100] },
  open: { name: "Open field", about: "No road. Your towers are the maze.", isFixed: false, health: [92, 92], flyerHealth: [100, 100] },
};

export const isMapId = (value: unknown): value is MapId => typeof value === "string" && Object.hasOwn(MAPS, value);

/** What's on a cell before anyone builds. */
export const GRASS = 0;
export const ROAD = 1;
/** Solid: nobody walks or builds here. */
export const ROCK = 2;

/** Anyone may build here. */
export const SHARED = -1;

export interface Field {
  map: MapId;
  isFixed: boolean;
  width: number;
  length: number;
  ground: Uint8Array;
  /** Whose lane each cell is in, or SHARED. */
  lane: Int8Array;
  /** Per player: the cells their enemies arrive on. */
  gates: number[][];
  core: number[];
  /** Per player: the line down the middle of the road. None on the open field, where towers decide the way. */
  walks: (Way | undefined)[];
  /** Per player: the way flyers take through the sky. Without one they fly straight to the core. */
  flights: (Way | undefined)[];
}

/** A line that enemies follow, with its curves cut into short straight pieces. */
export interface Way {
  /** From the gate to the core, in field units. */
  points: { readonly x: number; readonly y: number }[];
  /** For each point, how far it still is to the core. */
  left: number[];
}

type Corner = readonly [x: number, y: number];

interface Plan {
  width: number;
  length: number;
  /** One per player. Each road is two cells wide; a corner names its top left cell. */
  roads: Corner[][];
  /** Per player, in cells: where the flight starts, two points that pull it aside, and where it ends. */
  flights?: Curve[];
}

type Curve = readonly [from: Corner, pull: Corner, pullBack: Corner, to: Corner];

const FOR_ONE: Record<Exclude<MapId, "open">, Plan> = {
  switchback: {
    width: 20, length: 28,
    roads: [[[2, 0], [2, 4], [16, 4], [16, 10], [2, 10], [2, 16], [16, 16], [16, 22], [2, 22], [2, 26]]],
    // Out over the far bends and back, so flyers pass towers all over the map.
    flights: [[[3, 0.5], [21.5, 3], [21.5, 24], [3, 27.5]]],
  },
  spiral: {
    width: 20, length: 28,
    roads: [[[1, 0], [1, 24], [17, 24], [17, 3], [7, 3], [7, 18], [11, 18], [11, 9]]],
  },
};

/** For two, only the left road is drawn. The right one is its mirror image. */
const DUO = { width: 42, length: 32, laneLength: 21, laneWidth: 20 };
const FOR_TWO: Record<Exclude<MapId, "open">, Corner[]> = {
  switchback: [[2, 0], [2, 4], [16, 4], [16, 10], [2, 10], [2, 16], [16, 16], [16, 22], [20, 22], [20, 30]],
  spiral: [[9, 9], [9, 13], [5, 13], [5, 5], [13, 5], [13, 17], [1, 17], [1, 1], [17, 1], [17, 22], [20, 22], [20, 30]],
};

const made = new Map<string, Field>();

/** The ground for a map and a number of players. Shared, so never change it. */
export function fieldFor(map: MapId, players: number): Field {
  const key = `${map}-${players}`;
  let field = made.get(key);
  if (!field) made.set(key, (field = players > 1 ? makeForTwo(map) : makeForOne(map)));
  return field;
}

function blank(map: MapId, width: number, length: number): Field {
  return {
    map, isFixed: MAPS[map].isFixed, width, length,
    ground: new Uint8Array(width * length), lane: new Int8Array(width * length).fill(SHARED), gates: [], core: [], walks: [], flights: [],
  };
}

function makeForOne(map: MapId): Field {
  if (map === "open") {
    const field = blank(map, 20, 28);
    clearEnds(field);
    field.gates = [[9, 10]];
    field.core = [27 * 20 + 9, 27 * 20 + 10];
    return field;
  }
  const plan = FOR_ONE[map];
  const field = blank(map, plan.width, plan.length);
  layRoads(field, plan.roads);
  field.flights = (plan.flights ?? []).map(flightAlong);
  return field;
}

function makeForTwo(map: MapId): Field {
  const { width, length, laneLength, laneWidth } = DUO;
  const field = blank(map, width, length);
  for (let y = 0; y < laneLength; y++) {
    for (let x = 0; x < width; x++) {
      const cell = y * width + x;
      if (x < laneWidth) field.lane[cell] = 0;
      else if (x >= width - laneWidth) field.lane[cell] = 1;
      else field.ground[cell] = ROCK;
    }
  }
  if (map === "open") {
    clearEnds(field);
    field.gates = [[9, 10], [31, 32]];
    field.core = [(length - 1) * width + 20, (length - 1) * width + 21];
    return field;
  }
  const left = FOR_TWO[map];
  layRoads(field, [left, left.map(([x, y]): Corner => [width - 2 - x, y])]);
  return field;
}

const FLIGHT_PIECES = 32;

/** A Bézier curve in whole numbers, so it is the same on every computer. */
function flightAlong(curve: Curve): Way {
  const n = FLIGHT_PIECES;
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const pulls = [(n - i) ** 3, 3 * (n - i) ** 2 * i, 3 * (n - i) * i ** 2, i ** 3];
    const along = (axis: 0 | 1) => Math.trunc(curve.reduce((sum, p, k) => sum + Math.round(p[axis] * CELL) * pulls[k]!, 0) / n ** 3);
    return { x: along(0), y: along(1) };
  });
  return measured(points);
}

/** Corners are rounded off this far before and after the turn, in this many pieces. */
const BEND = CELL;
const BEND_PIECES = 5;

/** The middle of a road two cells wide, from the center of its first row of cells to the center of its last. */
function walkAlong(road: Corner[]): Way {
  const middle = road.map(([x, y]) => ({ x: (x + 1) * CELL, y: (y + 1) * CELL }));
  const points = [{ x: middle[0]!.x, y: middle[0]!.y - CELL / 2 }];
  for (let i = 1; i < middle.length - 1; i++) {
    const corner = middle[i]!;
    const toward = (p: { x: number; y: number }) =>
      ({ x: corner.x + Math.sign(p.x - corner.x) * BEND, y: corner.y + Math.sign(p.y - corner.y) * BEND });
    const [start, end] = [toward(middle[i - 1]!), toward(middle[i + 1]!)];
    const n = BEND_PIECES;
    for (let k = 0; k <= n; k++) {
      const along = (axis: "x" | "y") =>
        Math.trunc((start[axis] * (n - k) ** 2 + corner[axis] * 2 * (n - k) * k + end[axis] * k ** 2) / n ** 2);
      points.push({ x: along("x"), y: along("y") });
    }
  }
  const last = middle.at(-1)!;
  points.push({ x: last.x, y: last.y + CELL / 2 });
  return measured(points);
}

function measured(points: { x: number; y: number }[]): Way {
  const left = points.map(() => 0);
  for (let i = points.length - 2; i >= 0; i--) {
    const [a, b] = [points[i]!, points[i + 1]!];
    left[i] = left[i + 1]! + Math.floor(Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2));
  }
  return { points, left };
}

/** Two rows at each end of the open field stay free, so nobody can wall in the gate or the core. */
function clearEnds(field: Field): void {
  for (let i = 0; i < field.width * 2; i++) {
    if (field.ground[i] === GRASS) field.ground[i] = ROAD;
    field.ground[field.ground.length - 1 - i] = ROAD;
  }
}

function layRoads(field: Field, roads: Corner[][]): void {
  const stamp = (x: number, y: number) =>
    [y * field.width + x, y * field.width + x + 1, (y + 1) * field.width + x, (y + 1) * field.width + x + 1];
  for (const road of roads) {
    let [x, y] = road[0]!;
    field.gates.push(stamp(x, y).slice(0, 2));
    field.walks.push(walkAlong(road));
    for (const [toX, toY] of road) {
      for (;;) {
        for (const cell of stamp(x, y)) field.ground[cell] = ROAD;
        if (x === toX && y === toY) break;
        x += Math.sign(toX - x);
        y += Math.sign(toY - y);
      }
    }
  }
  const [x, y] = roads[0]!.at(-1)!;
  field.core = stamp(x, y).slice(2);
}

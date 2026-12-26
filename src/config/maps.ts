// ─────────────────────────────────────────────────────────────────────────────
// MAPS: the ground of every match.
//
// Fixed mazes have a road that never changes, drawn by listing its corners. You build on
// the grass beside it. On the open field, enemies walk on the grass and your towers are
// the maze. Every map also has a version for two, with a lane each and a shared end.
// ─────────────────────────────────────────────────────────────────────────────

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
}

export const MAPS: Record<MapId, MapData> = {
  switchback: { name: "Switchback", about: "The road is set. Find the best corners.", isFixed: true, health: [75, 75] },
  spiral: { name: "Spiral", about: "A long, winding road. The middle sees it all.", isFixed: true, health: [80, 80] },
  open: { name: "Open field", about: "No road. Your towers are the maze.", isFixed: false, health: [100, 100] },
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
}

type Corner = readonly [x: number, y: number];

interface Plan {
  width: number;
  length: number;
  /** One per player. Each road is two cells wide; a corner names its top left cell. */
  roads: Corner[][];
}

const FOR_ONE: Record<Exclude<MapId, "open">, Plan> = {
  switchback: {
    width: 20, length: 28,
    roads: [[[2, 0], [2, 4], [16, 4], [16, 10], [2, 10], [2, 16], [16, 16], [16, 22], [9, 22], [9, 26]]],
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
    ground: new Uint8Array(width * length), lane: new Int8Array(width * length).fill(SHARED), gates: [], core: [],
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

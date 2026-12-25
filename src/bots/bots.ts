// BOTS: scripted players. They measure balance, not fun: which plan wins too easily,
// and is a maze really worth more than the same gold spent without one?

import { FIELD, TOWERS, type TowerKind } from "../config/gameData";
import { Match } from "../sim/match";
import { GATE_CELLS, cellX, cellY, traceRoute } from "../sim/paths";
import { MAX_LEVEL, towerCenter, upgradeCost, type Command, type Sim } from "../sim/sim";

/** What to do next, or null to wait. Asked again after every purchase. */
export type Plan = (sim: Sim) => Command | null;

const MAX_TICKS = 20 * 60 * 40;

export interface Result {
  match: Match;
  won: boolean;
  wave: number;
  lives: number;
  route: number;
  towers: number;
  seconds: number;
}

/** Plays a whole match. Bots shop every half second and never sell. */
export function play(plan: Plan, options: { callEarly?: boolean } = {}): Result {
  const match = new Match();
  const { sim } = match;
  while (!sim.isOver && sim.tick < MAX_TICKS) {
    if (sim.tick % 10 === 0) {
      const wish = plan(sim);
      if (wish) match.send(wish);
      else if (sim.phase === "ready" || (options.callEarly && !sim.whyNotCall())) {
        match.send({ type: "callWave", player: 0 });
      }
    }
    match.step();
  }
  return {
    match, won: sim.phase === "won", wave: sim.wave, lives: sim.lives,
    route: sim.routeLength, towers: sim.towers.length, seconds: Math.round(sim.tick / 20),
  };
}

const gold = (sim: Sim) => sim.gold[0]!;

const build = (sim: Sim, kind: TowerKind, x: number, y: number): Command | null =>
  sim.whyNotBuild(0, kind, x, y) ? null : { type: "build", player: 0, kind, x, y };

/** Upgrades the tower that watches the most of the route. */
function upgradeBest(sim: Sim, only?: TowerKind): Command | null {
  const route = traceRoute(sim.blocked, sim.distance);
  const best = sim.towers
    .filter((t) => t.level < MAX_LEVEL && (!only || t.kind === only))
    .map((t) => ({ t, value: watched(route, t.kind, t.x, t.y) / upgradeCost(t) }))
    .sort((a, b) => b.value - a.value)[0]?.t;
  return best && gold(sim) >= upgradeCost(best) ? { type: "upgrade", player: 0, id: best.id } : null;
}

/** How many steps of the route a tower here would reach. */
function watched(route: number[], kind: TowerKind, x: number, y: number): number {
  const reach = TOWERS[kind].range / 1000;
  const cx = towerCenter(x) / 1000;
  const cy = towerCenter(y) / 1000;
  return route.filter((c) => (cellX(c) + 0.5 - cx) ** 2 + (cellY(c) + 0.5 - cy) ** 2 <= reach * reach).length;
}

/** Repeats a shopping list forever. */
const cycle = (mix: TowerKind[]) => (sim: Sim) => mix[sim.towers.length % mix.length]!;

// ── Without a maze: towers beside a route that stays straight ────────────────

export function noMaze(mix: TowerKind[], maxTowers = 24): Plan {
  const pick = cycle(mix);
  const spots: [number, number][] = [];
  for (const row of [13, 11, 15, 9, 17, 7, 19, 5, 21, 3, 23]) spots.push([7, row], [11, row], [5, row], [13, row]);
  return (sim) => {
    const kind = pick(sim);
    if (sim.towers.length < maxTowers) {
      if (gold(sim) < TOWERS[kind].cost) return null;
      for (const [x, y] of spots) {
        const command = build(sim, kind, x, y);
        if (command) return command;
      }
    }
    return upgradeBest(sim);
  };
}

// ── The classic: walls across the field, with the gap on alternating sides ───

export function wallSpots(walls: number): [number, number][] {
  const spots: [number, number][] = [];
  for (const y of [12, 15, 9, 18, 6, 21, 3].slice(0, walls)) {
    const openRight = (y / 3) % 2 === 0;
    for (let i = 0; i < 9; i++) spots.push([openRight ? i * 2 : FIELD.width - 2 - i * 2, y]);
  }
  return spots;
}

/**
 * Builds the walls strictly in order, closed side first, then upgrades. From the second
 * wall on, `special` towers take the middle of each wall, where they see most of the route.
 */
export function serpentine(walls: number, special: TowerKind[] = []): Plan {
  const spots = wallSpots(walls);
  return (sim) => {
    const index = spots.findIndex(([x, y]) => !sim.towerAt(x, y));
    if (index < 0) return upgradeBest(sim);
    const [x, y] = spots[index]!;
    const isMiddle = index >= 9 && x >= 6 && x <= 12;
    const kind = isMiddle && special.length > 0 ? special[(x / 2) % special.length]! : "bolt";
    return build(sim, kind, x, y);
  };
}

// ── A thoughtful player: buys whatever adds the most damage per gold ─────────

/**
 * Tries every spot near the route and asks: over the whole walk, how much more would
 * all towers together shoot? With `maze: false` the same player may not change the route,
 * which makes the two a fair test of what mazing is worth.
 */
export function thoughtful(mix: TowerKind[], maze: boolean): Plan {
  const pick = cycle(mix);
  const power = (kind: TowerKind, level: number) => {
    const data = TOWERS[kind];
    const hits = data.splash > 0 ? 2 : 1;
    // Frost earns its keep by slowing, so count it like a Bolt that costs the same.
    const damage = kind === "frost" ? (data.cost / 20) * 5 * 2 ** (level - 1) : data.damage[level - 1]! * hits;
    return damage / data.cooldown;
  };
  return (sim) => {
    const route = traceRoute(sim.blocked, sim.distance);
    const reach = sim.towers.map((t) => watched(route, t.kind, t.x, t.y));
    const now = sim.towers.reduce((sum, t, i) => sum + power(t.kind, t.level) * reach[i]!, 0);
    let best: Command | null = null;
    let bestRate = 0;
    const consider = (command: Command, rate: number) => {
      if (rate > bestRate) {
        bestRate = rate;
        best = command;
      }
    };

    sim.towers.forEach((t, i) => {
      if (sim.whyNotUpgrade(0, t.id)) return;
      const extra = (power(t.kind, t.level + 1) - power(t.kind, t.level)) * reach[i]!;
      consider({ type: "upgrade", player: 0, id: t.id }, extra / upgradeCost(t));
    });

    const kind = pick(sim);
    if (gold(sim) < TOWERS[kind].cost) return best;
    const span = maze ? 2 : 4;
    const near = new Set<number>();
    for (const cell of route) {
      for (let dx = -span; dx < span; dx++) {
        for (let dy = -span; dy < span; dy++) near.add((cellY(cell) + dy) * 100 + cellX(cell) + dx);
      }
    }
    for (const key of near) {
      const x = key % 100;
      const y = Math.trunc(key / 100);
      const command = build(sim, kind, x, y);
      if (!command) continue;
      const blocked = sim.blockedWith(x, y);
      const distance = sim.distancesWith(x, y);
      if (!maze && distance[GATE_CELLS[0]!] !== sim.distance[GATE_CELLS[0]!]) continue;
      const newRoute = traceRoute(blocked, distance);
      const after = sim.towers.reduce((sum, t) => sum + power(t.kind, t.level) * watched(newRoute, t.kind, t.x, t.y), 0)
        + power(kind, 1) * watched(newRoute, kind, x, y);
      consider(command, (after - now) / TOWERS[kind].cost);
    }
    return best;
  };
}

const MIX: TowerKind[] = ["bolt", "bolt", "bolt", "cannon", "bolt", "frost"];

export const PLANS: Record<string, () => Plan> = {
  "no maze, bolts": () => thoughtful(["bolt"], false),
  "no maze, cannons": () => thoughtful(["cannon"], false),
  "no maze, mixed": () => thoughtful(MIX, false),
  "no maze, frost + cannons": () => thoughtful(["cannon", "frost"], false),
  "loose maze, bolts": () => thoughtful(["bolt"], true),
  "loose maze, cannons": () => thoughtful(["cannon"], true),
  "loose maze, mixed": () => thoughtful(MIX, true),
  "loose maze, frost + bolts": () => thoughtful(["bolt", "bolt", "frost"], true),
  "loose maze, frost + cannons": () => thoughtful(["cannon", "frost"], true),
  "2 walls, bolts": () => serpentine(2),
  "3 walls, bolts": () => serpentine(3),
  "6 walls, bolts": () => serpentine(6),
  "2 walls, cannon + frost": () => serpentine(2, ["cannon", "frost"]),
  "3 walls, cannon + frost": () => serpentine(3, ["cannon", "frost"]),
  "6 walls, cannon + frost": () => serpentine(6, ["cannon", "frost"]),
  "3 walls, cannon": () => serpentine(3, ["cannon"]),
  "3 walls, frost": () => serpentine(3, ["frost"]),
  "beginner: beside the path": () => noMaze(["bolt", "bolt", "cannon", "frost"]),
};

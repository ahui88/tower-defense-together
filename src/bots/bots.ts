// BOTS: scripted players. They measure balance, not fun: which plan wins too easily, and on
// the open field, is a maze really worth more than the same gold spent without one?

import { TOWERS, maxLevel, statsOf, type PathId, type TowerKind } from "../config/gameData";
import type { MapId } from "../config/maps";
import { Match } from "../sim/match";
import { cellX, cellY, traceRoute } from "../sim/paths";
import { hasChoice, towerCenter, upgradeCost, type Command, type Sim, type Tower } from "../sim/sim";

/** What to do next, or null to wait. Asked again after every purchase. */
export type Plan = (sim: Sim, me: number) => Command | null;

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

export interface PlayOptions {
  map?: MapId;
  callEarly?: boolean;
}

/** Plays a whole match, with one plan per player. Bots shop every half second and never sell. */
export function play(plans: Plan | Plan[], options: PlayOptions = {}): Result {
  const team = Array.isArray(plans) ? plans : [plans];
  const match = new Match({ map: options.map ?? "open", players: team.length });
  const { sim } = match;
  while (!sim.isOver && sim.tick < MAX_TICKS) {
    if (sim.tick % 10 === 0) {
      team.forEach((plan, me) => {
        const wish = plan(sim, me);
        if (wish) match.send(wish);
        else if (sim.phase === "ready" || (options.callEarly && !sim.whyNotCall(me))) {
          match.send({ type: "callWave", player: me });
        }
      });
    }
    match.step();
  }
  return {
    match, won: sim.phase === "won", wave: sim.wave, lives: sim.lives,
    route: sim.routeLength(), towers: sim.towers.length, seconds: Math.round(sim.tick / 20),
  };
}

const build = (sim: Sim, me: number, kind: TowerKind, x: number, y: number): Command | null =>
  sim.whyNotBuild(me, kind, x, y) ? null : { type: "build", player: me, kind, x, y };

const mine = (sim: Sim, me: number) => sim.towers.filter((t) => t.owner === me);

const routeOf = (sim: Sim, me: number) => traceRoute(sim.field, sim.blocked, sim.distance, me);

/** Where my lane starts, so plans made for one player fit any lane. */
const laneLeft = (sim: Sim, me: number) => (me === 0 ? 0 : sim.field.width - 20);

/** What Bolts become at level 4. "both" takes turns. */
export type Choice = PathId | "both" | "never";

const pathFor = (choice: Choice, tower: Tower): PathId =>
  choice === "both" || choice === "never" ? (tower.id % 2 ? "pierce" : "volley") : choice;

const upgradeOf = (me: number, tower: Tower, choice: Choice): Command =>
  ({ type: "upgrade", player: me, id: tower.id, ...(hasChoice(tower) && { path: pathFor(choice, tower) }) });

/** Upgrades the tower that watches the most of the route. */
function upgradeBest(sim: Sim, me: number, choice: Choice = "both"): Command | null {
  const route = routeOf(sim, me);
  const best = mine(sim, me)
    .filter((t) => t.level < maxLevel(t.kind) && !(choice === "never" && hasChoice(t)))
    .map((t) => ({ t, value: watched(sim, route, t.kind, t.x, t.y) / upgradeCost(t) }))
    .sort((a, b) => b.value - a.value)[0]?.t;
  return best && sim.gold[me]! >= upgradeCost(best) ? upgradeOf(me, best, choice) : null;
}

/** How many steps of the route a tower here would reach. */
function watched(sim: Sim, route: number[], kind: TowerKind, x: number, y: number): number {
  const reach = TOWERS[kind].range / 1000;
  const cx = towerCenter(x) / 1000;
  const cy = towerCenter(y) / 1000;
  return route.filter((c) =>
    (cellX(sim.field, c) + 0.5 - cx) ** 2 + (cellY(sim.field, c) + 0.5 - cy) ** 2 <= reach * reach).length;
}

/** Repeats a shopping list forever. */
const cycle = (mix: TowerKind[]) => (sim: Sim, me: number) => mix[mine(sim, me).length % mix.length]!;

// ── A beginner: any free spot beside the road, front to back, few upgrades ───

export function beginner(mix: TowerKind[], maxTowers = 24, choice: Choice = "both"): Plan {
  const pick = cycle(mix);
  return (sim, me) => {
    const kind = pick(sim, me);
    if (mine(sim, me).length >= maxTowers) return upgradeBest(sim, me, choice);
    if (sim.gold[me]! < TOWERS[kind].cost) return null;
    const route = routeOf(sim, me);
    for (let i = 3; i < route.length; i += 2) {
      const x = cellX(sim.field, route[i]!);
      const y = cellY(sim.field, route[i]!);
      for (const [dx, dy] of [[-3, 0], [2, 0], [0, -3], [0, 2]] as const) {
        const command = build(sim, me, kind, x + dx, y + dy);
        if (command && sim.distancesWith(x + dx, y + dy)[route[0]!] === sim.distance[route[0]!]) return command;
        if (command && sim.field.isFixed) return command;
      }
    }
    return upgradeBest(sim, me);
  };
}

// ── The classic: walls across the field, with the gap on alternating sides ───

export function wallSpots(walls: number): [number, number][] {
  const spots: [number, number][] = [];
  // Walls three rows apart leave a one-cell corridor. The first goes up mid-field.
  for (const y of [12, 15, 9, 18, 6, 21, 3].slice(0, walls)) {
    const openRight = (y / 3) % 2 === 0;
    for (let i = 0; i < 9; i++) spots.push([openRight ? i * 2 : 18 - i * 2, y]);
  }
  return spots;
}

/**
 * Builds the walls strictly in order, closed side first, then upgrades. From the second
 * wall on, `special` towers take the middle of each wall, where they see most of the route.
 */
export function serpentine(walls: number, special: TowerKind[] = [], choice: Choice = "both"): Plan {
  const spots = wallSpots(walls);
  return (sim, me) => {
    const left = laneLeft(sim, me);
    const index = spots.findIndex(([x, y]) => !sim.towerAt(x + left, y));
    if (index < 0) return upgradeBest(sim, me, choice);
    const [x, y] = spots[index]!;
    const isMiddle = index >= 9 && x >= 6 && x <= 12;
    const kind = isMiddle && special.length > 0 ? special[(x / 2) % special.length]! : "bolt";
    return build(sim, me, kind, x + left, y);
  };
}

// ── A thoughtful player: buys whatever adds the most damage per gold ─────────

/**
 * Tries every spot near the route and asks: over the whole walk, how much more would
 * all towers together shoot? With `maze: false` the same player may not change the route,
 * which makes the two a fair test of what mazing is worth.
 */
export function thoughtful(mix: TowerKind[], maze: boolean, choice: Choice = "both"): Plan {
  const pick = cycle(mix);
  const power = (kind: TowerKind, level: number) => {
    const data = TOWERS[kind];
    const hits = data.splash > 0 ? 2 : 1;
    // Frost earns its keep by slowing, so count it like a Bolt that costs the same.
    const damage = kind === "frost" ? (data.cost / 20) * 5 * 2 ** (level - 1) : (level > data.damage.length ? 60 : statsOf(kind, level, null).damage * hits);
    return damage / data.cooldown;
  };
  return (sim, me) => {
    const route = routeOf(sim, me);
    const team = mine(sim, me);
    const reach = team.map((t) => watched(sim, route, t.kind, t.x, t.y));
    const now = team.reduce((sum, t, i) => sum + power(t.kind, t.level) * reach[i]!, 0);
    let best: Command | null = null;
    let bestRate = 0;
    const consider = (command: Command, rate: number) => {
      if (rate > bestRate) {
        bestRate = rate;
        best = command;
      }
    };

    team.forEach((t, i) => {
      if (choice === "never" && hasChoice(t)) return;
      const command = upgradeOf(me, t, choice);
      if (command.type !== "upgrade" || sim.whyNotUpgrade(me, t.id, command.path)) return;
      const extra = (power(t.kind, t.level + 1) - power(t.kind, t.level)) * reach[i]!;
      consider(command, extra / upgradeCost(t));
    });

    const kind = pick(sim, me);
    if (sim.gold[me]! < TOWERS[kind].cost) return best;
    const span = maze ? 2 : 4;
    const near = new Set<number>();
    for (const cell of route) {
      const x = cellX(sim.field, cell);
      const y = cellY(sim.field, cell);
      for (let dx = -span; dx < span; dx++) for (let dy = -span; dy < span; dy++) near.add((y + dy) * 100 + x + dx);
    }
    for (const key of near) {
      const x = key % 100;
      const y = Math.trunc(key / 100);
      const command = build(sim, me, kind, x, y);
      if (!command) continue;
      if (sim.field.isFixed) {
        consider(command, (power(kind, 1) * watched(sim, route, kind, x, y)) / TOWERS[kind].cost);
        continue;
      }
      const distance = sim.distancesWith(x, y);
      if (!maze && distance[route[0]!] !== sim.distance[route[0]!]) continue;
      const newRoute = traceRoute(sim.field, sim.blockedWith(x, y), distance, me);
      const after = team.reduce((sum, t) => sum + power(t.kind, t.level) * watched(sim, newRoute, t.kind, t.x, t.y), 0)
        + power(kind, 1) * watched(sim, newRoute, kind, x, y);
      consider(command, (after - now) / TOWERS[kind].cost);
    }
    return best;
  };
}

const MIX: TowerKind[] = ["bolt", "bolt", "bolt", "cannon", "bolt", "frost"];

export const OPEN_PLANS: Record<string, () => Plan> = {
  "no maze, bolts": () => thoughtful(["bolt"], false),
  "no maze, cannons": () => thoughtful(["cannon"], false),
  "no maze, mixed": () => thoughtful(MIX, false),
  "no maze, frost + cannons": () => thoughtful(["cannon", "frost"], false),
  "loose maze, bolts": () => thoughtful(["bolt"], true),
  "loose maze, mixed": () => thoughtful(MIX, true),
  "2 walls, bolts": () => serpentine(2),
  "3 walls, bolts": () => serpentine(3),
  "6 walls, bolts": () => serpentine(6),
  "6 walls, bolts, pierce": () => serpentine(6, [], "pierce"),
  "6 walls, bolts, volley": () => serpentine(6, [], "volley"),
  "6 walls, bolts, no level 4": () => serpentine(6, [], "never"),
  "3 walls, bolts, pierce": () => serpentine(3, [], "pierce"),
  "3 walls, bolts, volley": () => serpentine(3, [], "volley"),
  "3 walls, cannon + frost": () => serpentine(3, ["cannon", "frost"]),
  "6 walls, cannon + frost": () => serpentine(6, ["cannon", "frost"]),
  "beginner: beside the path": () => beginner(["bolt", "bolt", "cannon", "frost"]),
};

/** On a fixed road there's no maze to plan, only what to buy and where to put it. */
export const ROAD_PLANS: Record<string, () => Plan> = {
  "beginner, bolts": () => beginner(["bolt"]),
  "beginner, mixed": () => beginner(MIX),
  "good spots, bolts": () => thoughtful(["bolt"], false),
  "good spots, bolts, pierce": () => thoughtful(["bolt"], false, "pierce"),
  "good spots, bolts, volley": () => thoughtful(["bolt"], false, "volley"),
  "good spots, bolts, no level 4": () => thoughtful(["bolt"], false, "never"),
  "good spots, cannons": () => thoughtful(["cannon"], false),
  "good spots, mixed": () => thoughtful(MIX, false),
  "good spots, frost + bolts": () => thoughtful(["bolt", "bolt", "frost"], false),
  "good spots, cannons + frost": () => thoughtful(["cannon", "cannon", "frost"], false),
};

export const plansFor = (map: MapId) => (map === "open" ? OPEN_PLANS : ROAD_PLANS);

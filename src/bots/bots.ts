// BOTS: scripted players. They measure balance, not fun: which plan wins too easily, and on
// the open field, is a maze really worth more than the same gold spent without one?

import { CELL, ENEMIES, HEROES, RELICS, costOf, maxLevel, statsOf, type HeroId, type PathId, type RelicId, type TowerKind } from "../config/gameData";
import type { MapId } from "../config/maps";
import { Match } from "../sim/match";
import { cellAt, cellX, cellY, centerOf, traceRoute, type Spot } from "../sim/paths";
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
  easy?: boolean[];
  heroes?: HeroId[];
  /** Use the heroes' powers whenever it's worth it. */
  powers?: boolean;
  /** Choose relics this way. Left out, they never choose. */
  relics?: RelicTaste;
  seed?: number;
  weather?: boolean;
  /** Send the hero to throw saboteurs off towers, and back to their post afterwards. */
  helps?: boolean;
}

/** Plays a whole match, with one plan per player. Bots shop every half second and never sell. */
export function play(plans: Plan | Plan[], options: PlayOptions = {}): Result {
  const team = Array.isArray(plans) ? plans : [plans];
  const match = new Match({ map: options.map ?? "open", players: team.length, easy: options.easy, heroes: options.heroes, seed: options.seed, weather: options.weather });
  const { sim } = match;
  while (!sim.isOver && sim.tick < MAX_TICKS) {
    if (sim.tick % 10 === 0) {
      team.forEach((plan, me) => {
        const power = options.powers ? usePower(sim, me) : null;
        if (power) match.send(power);
        const help = options.helps ? goHelp(sim, me) : null;
        if (help) match.send(help);
        const relic = options.relics ? chooseRelic(sim, me, options.relics) : null;
        if (relic) match.send(relic);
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

/** To the closest tower that can't shoot. They go home again by themselves. */
function goHelp(sim: Sim, me: number): Command | null {
  const hero = sim.heroes[me]!;
  if (hero.down > 0 || hero.errand > 0) return null;
  const gap = (t: Tower) => (towerCenter(t.x) - hero.x) ** 2 + (towerCenter(t.y) - hero.y) ** 2;
  const silent = sim.towers.filter((t) => sim.saboteurOn(t.id) && sim.spotBeside(me, t)).sort((a, b) => gap(a) - gap(b))[0];
  return silent ? { type: "help", player: me, id: silent.id } : null;
}

/** `best`: whatever suits the most of their towers. `first`: the first one they see. Or always the same one, for tests. */
export type RelicTaste = "best" | "first" | RelicId;
function chooseRelic(sim: Sim, me: number, taste: RelicTaste): Command | null {
  const offer = sim.offers[me]!;
  if (offer.length === 0) return null;
  const own = sim.towers.filter((t) => t.owner === me);
  const worth = (id: RelicId) => {
    if (id === taste) return 1e9;
    const { suits } = RELICS[id];
    return suits.length === 0 ? 6 : own.filter((t) => suits.includes(t.kind) || (t.path && suits.includes(t.path))).reduce((sum, t) => sum + t.level, 0);
  };
  const id = taste === "first" ? offer[0]! : offer.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  return { type: "relic", player: me, id };
}

/** Where a power does the most: where the enemies crowd, or for a Captain where the most towers have someone to shoot at. */
function usePower(sim: Sim, me: number): Command | null {
  if (sim.whyNotPower(me)) return null;
  const hero = sim.heroes[me]!;
  const { reach } = HEROES[hero.id].power;
  const isNear = (a: Spot, b: Spot, r: number) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= r * r;
  let best: Spot | null = null;
  let most = hero.id === "captain" ? 5 : 3;
  const consider = (spot: Spot, value: number) => {
    if (value >= most && !sim.whyNotPower(me, spot)) [best, most] = [spot, value + 1];
  };
  if (hero.id === "captain") {
    const busy = sim.towers.filter((t) => t.kind !== "wall").map((t) => ({ t, x: towerCenter(t.x), y: towerCenter(t.y) }))
      .filter((at) => sim.enemies.some((e) => isNear(at, e, statsOf(at.t.kind, at.t.level, at.t.path).range)));
    for (const { x, y } of busy) consider({ x, y }, busy.reduce((sum, at) => sum + (isNear(at, { x, y }, reach) ? at.t.level : 0), 0));
  } else {
    const isBlind = hero.id === "warden";
    const worth = { walker: 1, runner: 1, flyer: 1, brute: 2, treasure: 2, saboteur: 2, boss: hero.id === "huntress" ? 4 : 1 };
    for (const { x, y } of sim.enemies) consider({ x, y }, sim.enemies.reduce((sum, e) => sum + (isNear(e, { x, y }, reach) && !(isBlind && ENEMIES[e.kind].flies) ? worth[e.kind] : 0), 0));
  }
  return best && { type: "power", player: me, x: (best as Spot).x, y: (best as Spot).y };
}

const build = (sim: Sim, me: number, kind: TowerKind, x: number, y: number): Command | null =>
  sim.whyNotBuild(me, kind, x, y) ? null : { type: "build", player: me, kind, x, y };

const mine = (sim: Sim, me: number) => sim.towers.filter((t) => t.owner === me);

const routeOf = (sim: Sim, me: number) => traceRoute(sim.field, sim.blocked, sim.distance, me);

/** Where my lane starts, so plans made for one player fit any lane. */
const laneLeft = (sim: Sim, me: number) => (me === 0 ? 0 : sim.field.width - 20);

/** What a tower on the shopping list is, and becomes. */
export type Element = "fire" | "ice" | "storm";
export type Item = "bolt" | "cannon" | Element;
const kindOf = (item: Item): TowerKind => (item === "bolt" || item === "cannon" ? item : "mage");

/** What Bolts become at level 4. "both" takes turns. */
export type Choice = "pierce" | "volley" | "both" | "never";

/** Mages take turns through the elements of the list. */
function pathFor(sim: Sim, tower: Tower, choice: Choice, mix: Item[]): PathId {
  if (tower.kind === "mage") {
    const elements = mix.filter((i): i is Element => kindOf(i) === "mage");
    const mages = sim.towers.filter((t) => t.kind === "mage" && t.owner === tower.owner);
    return elements[mages.indexOf(tower) % elements.length] ?? "fire";
  }
  return choice === "both" || choice === "never" ? (tower.id % 2 ? "pierce" : "volley") : choice;
}

const upgradeOf = (sim: Sim, me: number, tower: Tower, choice: Choice, mix: Item[]): Command & { type: "upgrade" } =>
  ({ type: "upgrade", player: me, id: tower.id, ...(hasChoice(tower) && { path: pathFor(sim, tower, choice, mix) }) });

/** Upgrades the tower that watches the most of the route. */
function upgradeBest(sim: Sim, me: number, choice: Choice = "both", mix: Item[] = []): Command | null {
  const route = sim.routeSpots(me);
  const best = mine(sim, me)
    .filter((t) => t.kind !== "wall" && t.level < maxLevel(t.kind) && !(choice === "never" && t.kind === "bolt" && hasChoice(t)))
    .map((t) => ({ t, value: watched(route, t.kind, t.x, t.y) / upgradeCost(t) }))
    .sort((a, b) => b.value - a.value)[0]?.t;
  return best && sim.gold[me]! >= upgradeCost(best) ? upgradeOf(sim, me, best, choice, mix) : null;
}

/** How many steps of the route a tower here would reach. */
function watched(route: Spot[], kind: TowerKind, x: number, y: number): number {
  const reach = statsOf(kind, 1, null).range / 1000;
  const cx = towerCenter(x) / 1000;
  const cy = towerCenter(y) / 1000;
  return route.filter((p) => (p.x / 1000 - cx) ** 2 + (p.y / 1000 - cy) ** 2 <= reach * reach).length;
}

/** Repeats a shopping list forever. */
const cycle = (mix: Item[]) => (sim: Sim, me: number) => kindOf(mix[mine(sim, me).length % mix.length]!);

// ── A beginner: any free spot beside the road, front to back, few upgrades ───

export function beginner(mix: Item[], maxTowers = 24, choice: Choice = "both"): Plan {
  const pick = cycle(mix);
  return (sim, me) => {
    const kind = pick(sim, me);
    if (mine(sim, me).length >= maxTowers) return upgradeBest(sim, me, choice, mix);
    if (sim.gold[me]! < costOf(kind)) return null;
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
    return upgradeBest(sim, me, choice, mix);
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
export function serpentine(walls: number, special: Item[] = [], choice: Choice = "both"): Plan {
  const spots = wallSpots(walls);
  return (sim, me) => {
    const left = laneLeft(sim, me);
    const index = spots.findIndex(([x, y]) => !sim.towerAt(x + left, y));
    if (index < 0) return upgradeBest(sim, me, choice, special);
    const [x, y] = spots[index]!;
    const isMiddle = index >= 9 && x >= 6 && x <= 12;
    const kind = isMiddle && special.length > 0 ? kindOf(special[(x / 2) % special.length]!) : "bolt";
    return build(sim, me, kind, x + left, y);
  };
}

/**
 * How you'd play it with walls: the whole maze from cheap blocks first, then real towers in place
 * of the blocks that see the most of the way.
 */
export function masonry(walls: number, mix: Item[], choice: Choice = "both"): Plan {
  const spots = wallSpots(walls);
  return (sim, me) => {
    const left = laneLeft(sim, me);
    const real = mine(sim, me).filter((t) => t.kind !== "wall");
    const route = sim.routeSpots(me);
    const raise = (): Command | null => {
      const kind = kindOf(mix[real.length % mix.length]!);
      const best = mine(sim, me).filter((t) => t.kind === "wall")
        .map((t) => ({ t, seen: watched(route, kind, t.x, t.y) })).sort((a, b) => b.seen - a.seen)[0]?.t;
      return best ? build(sim, me, kind, best.x, best.y) : null;
    };
    const index = spots.findIndex(([x, y]) => !sim.towerAt(x + left, y));
    // Two walls, then guns, then the rest of the maze between waves.
    if (index >= 0 && (index < 18 || real.length >= 4 + (index / 9) * 2)) return build(sim, me, "wall", spots[index]![0] + left, spots[index]![1]);
    if (real.length < 8 + sim.wave) return raise();
    return upgradeBest(sim, me, choice, mix) ?? (sim.gold[me]! > 200 ? raise() : null);
  };
}

// ── A thoughtful player: buys whatever adds the most damage per gold ─────────

/**
 * Tries every spot near the route and asks: over the whole walk, how much more would
 * all towers together shoot? With `maze: false` the same player may not change the route,
 * which makes the two a fair test of what mazing is worth.
 */
export function thoughtful(mix: Item[], maze: boolean, choice: Choice = "both", maxTowers = Infinity): Plan {
  const pick = cycle(mix);
  const power = (kind: TowerKind, level: number, path: PathId | null) => {
    const { damage, cooldown, splash, arrows, pierce, burn, burnTicks, slowMax, jumps } = statsOf(kind, level, path);
    const hits = (splash > 0 || pierce > 0 ? 2 : 1) * arrows + jumps * 0.7;
    // Ice earns its keep by slowing, so what it adds to others counts as its own.
    return (damage * hits + (burn * burnTicks) / 10 + slowMax * level * 0.3) / cooldown;
  };
  return (sim, me) => {
    const route = routeOf(sim, me);
    const steps = sim.routeSpots(me);
    const team = mine(sim, me);
    const reach = team.map((t) => watched(steps, t.kind, t.x, t.y));
    const now = team.reduce((sum, t, i) => sum + power(t.kind, t.level, t.path) * reach[i]!, 0);
    let best: Command | null = null;
    let bestRate = 0;
    const consider = (command: Command, rate: number) => {
      if (rate > bestRate) {
        bestRate = rate;
        best = command;
      }
    };

    team.forEach((t, i) => {
      if (choice === "never" && t.kind === "bolt" && hasChoice(t)) return;
      const command = upgradeOf(sim, me, t, choice, mix);
      if (sim.whyNotUpgrade(me, t.id, command.path)) return;
      const extra = (power(t.kind, t.level + 1, command.path ?? t.path) - power(t.kind, t.level, t.path)) * reach[i]!;
      consider(command, extra / upgradeCost(t));
    });

    const kind = pick(sim, me);
    if (team.length >= maxTowers || sim.gold[me]! < costOf(kind)) return best;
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
        consider(command, (power(kind, 1, null) * watched(steps, kind, x, y)) / costOf(kind));
        continue;
      }
      const distance = sim.distancesWith(x, y);
      if (!maze && distance[route[0]!] !== sim.distance[route[0]!]) continue;
      const newRoute = traceRoute(sim.field, sim.blockedWith(x, y), distance, me);
      const newSpots = newRoute.map((c) => centerOf(sim.field, c));
      const after = team.reduce((sum, t) => sum + power(t.kind, t.level, t.path) * watched(newSpots, t.kind, t.x, t.y), 0)
        + power(kind, 1, null) * watched(newSpots, kind, x, y);
      consider(command, (after - now) / costOf(kind));
    }
    return best;
  };
}

export const MIX: Item[] = ["bolt", "bolt", "ice", "cannon", "bolt", "fire", "bolt", "storm"];

/** The same plan, but it also trains the Warden: one level after every wave from the third on. */
export const withWarden = (plan: Plan, upTo = 4): Plan => (sim, me) => {
  const { level } = sim.heroes[me]!;
  if (level < upTo && sim.wave >= 2 + level && !sim.whyNotTrain(me)) return { type: "train", player: me, level: level + 1 };
  return plan(sim, me);
};
/** Puts everything into the Warden first: he must not win the match alone. */
export const wardenFirst = (plan: Plan): Plan => (sim, me) =>
  sim.heroes[me]!.level < 5 && sim.whyNotTrain(me) !== "tooEarly" ? (sim.whyNotTrain(me) ? null : { type: "train", player: me, level: sim.heroes[me]!.level + 1 }) : plan(sim, me);
/** Nothing but the Warden, no towers at all. */
export const onlyWarden: Plan = (sim, me) =>
  sim.whyNotTrain(me) ? null : { type: "train", player: me, level: sim.heroes[me]!.level + 1 };

/** Sends the Warden wherever `spot` says, a cell, whenever that is more than a step from where he guards now. */
const posted = (plan: Plan, spot: (sim: Sim, me: number) => number | undefined): Plan => (sim, me) => {
  const cell = spot(sim, me);
  const { post } = sim.heroes[me]!;
  if (cell === undefined) return plan(sim, me);
  const [x, y] = [cellX(sim.field, cell), cellY(sim.field, cell)];
  const isThere = Math.abs(x * CELL + CELL / 2 - post.x) <= CELL && Math.abs(y * CELL + CELL / 2 - post.y) <= CELL;
  return isThere || sim.whyNotMove(x, y) ? plan(sim, me) : { type: "move", player: me, x, y };
};
/** Keeps him on whoever has come farthest: the most a very busy player could get out of him. */
export const roaming = (plan: Plan): Plan => posted(plan, (sim) => {
  const walking = sim.enemies.filter((e) => !ENEMIES[e.kind].flies);
  const cellOf = (e: Spot) => cellAt(sim.field, Math.trunc(e.x / CELL), Math.trunc(e.y / CELL));
  const first = walking.reduce<typeof walking[0] | undefined>((a, b) => (a && sim.distance[cellOf(a)]! <= sim.distance[cellOf(b)]! ? a : b), undefined);
  return first && cellOf(first);
});
/** Parks him where the most towers can shoot at whoever he holds. */
export const inTheThick = (plan: Plan): Plan => posted(plan, (sim, me) => {
  if (!sim.isBetweenWaves || sim.towers.length === 0) return undefined;
  const covered = (cell: number) => sim.towers.reduce((sum, t) => sum + t.level * (t.kind === "wall" ? 0 : watched([centerOf(sim.field, cell)], t.kind, t.x, t.y)), 0);
  return routeOf(sim, me).reduce((a, b) => (covered(b) > covered(a) ? b : a));
});

export const OPEN_PLANS: Record<string, () => Plan> = {
  "no maze, bolts": () => thoughtful(["bolt"], false),
  "no maze, cannons": () => thoughtful(["cannon"], false),
  "no maze, mixed": () => thoughtful(MIX, false),
  "no maze, ice + cannons": () => thoughtful(["cannon", "ice"], false),
  "no maze, lightning": () => thoughtful(["storm"], false),
  "loose maze, bolts": () => thoughtful(["bolt"], true),
  "loose maze, mixed": () => thoughtful(MIX, true),
  "2 walls, bolts": () => serpentine(2),
  "3 walls, bolts": () => serpentine(3),
  "6 walls, bolts": () => serpentine(6),
  "3 walls, cannon + ice": () => serpentine(3, ["cannon", "ice"]),
  "3 walls, three mages": () => serpentine(3, ["fire", "ice", "storm"]),
  "6 walls, cannon + ice": () => serpentine(6, ["cannon", "ice"]),
  "6 walls, three mages": () => serpentine(6, ["fire", "ice", "storm"]),
  "stone maze, bolts": () => masonry(6, ["bolt"]),
  "stone maze, mixed": () => masonry(6, MIX),
  "stone maze, three mages": () => masonry(6, ["fire", "ice", "storm"]),
  "stone maze, cannon + ice": () => masonry(6, ["cannon", "ice"]),
  "small stone maze, mixed": () => masonry(3, MIX),
  "beginner: beside the path": () => beginner(["bolt", "bolt", "cannon", "ice"]),
  "3 walls, cannon + ice, Warden": () => withWarden(serpentine(3, ["cannon", "ice"])),
  "no maze, mixed, Warden": () => withWarden(thoughtful(MIX, false)),
  "Warden first, no maze": () => wardenFirst(thoughtful(MIX, false)),
  "no maze, mixed, Warden roams": () => roaming(withWarden(thoughtful(MIX, false))),
  "no maze, mixed, Warden up front": () => inTheThick(withWarden(thoughtful(MIX, false))),
  "3 walls, cannon + ice, Warden up front": () => inTheThick(withWarden(serpentine(3, ["cannon", "ice"]))),
};

/** On a fixed road there's no maze to plan, only what to buy and where to put it. */
export const ROAD_PLANS: Record<string, () => Plan> = {
  "beginner, bolts": () => beginner(["bolt"]),
  "beginner, mixed": () => beginner(MIX),
  "good spots, bolts": () => thoughtful(["bolt"], false),
  "10 strong bolts, pierce": () => thoughtful(["bolt"], false, "pierce", 10),
  "10 strong bolts, volley": () => thoughtful(["bolt"], false, "volley", 10),
  "10 strong bolts, no level 4": () => thoughtful(["bolt"], false, "never", 10),
  "good spots, cannons": () => thoughtful(["cannon"], false),
  "good spots, mixed": () => thoughtful(MIX, false),
  "good spots, fire": () => thoughtful(["fire"], false),
  "good spots, ice": () => thoughtful(["ice"], false),
  "good spots, lightning": () => thoughtful(["storm"], false),
  "good spots, three mages": () => thoughtful(["fire", "storm", "ice"], false),
  "good spots, ice + bolts": () => thoughtful(["bolt", "bolt", "ice"], false),
  "good spots, cannons + ice": () => thoughtful(["cannon", "cannon", "ice"], false),
  "beginner, mixed, Warden": () => withWarden(beginner(MIX)),
  "good spots, mixed, Warden": () => withWarden(thoughtful(MIX, false)),
  "good spots, ice, Warden": () => withWarden(thoughtful(["ice"], false)),
  "Warden first, mixed": () => wardenFirst(thoughtful(MIX, false)),
  "beginner, mixed, Warden roams": () => roaming(withWarden(beginner(MIX))),
  "beginner, mixed, Warden up front": () => inTheThick(withWarden(beginner(MIX))),
  "good spots, mixed, Warden roams": () => roaming(withWarden(thoughtful(MIX, false))),
  "good spots, mixed, Warden up front": () => inTheThick(withWarden(thoughtful(MIX, false))),
  "Warden first, mixed, roams": () => roaming(wardenFirst(thoughtful(MIX, false))),
  "Warden alone, roams": () => roaming(onlyWarden),
};

export const plansFor = (map: MapId) => (map === "open" ? OPEN_PLANS : ROAD_PLANS);

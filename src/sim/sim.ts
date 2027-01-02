// ─────────────────────────────────────────────────────────────────────────────
// SIM: the whole game without a picture.
//
// It moves in ticks, 20 per second. Players change it only by sending commands.
// Same commands on the same ticks = exactly the same match, on every computer.
// That's what makes online play, replays and scripted test players possible, so:
// no clock, no randomness, whole numbers only, and nothing from the screen.
// ─────────────────────────────────────────────────────────────────────────────

import {
  BLOW_GROWTH, BOSS_SLOW_MOST, CRAFTS, GEAR, LESSON, SABOTAGE, WEATHER, WEATHER_DECK, hasFlyers, BURN_BEAT, CELL, ENEMIES, FIRM_TICKS, HERO, HEROES, JUMP_KEEPS, REACT, REACTION_IDS, RELIC, RELICS, RELIC_IDS, ROAR, RULES, SHATTER_REACH, TICKS_PER_SECOND, TOWERS, WAVES, costOf, hasBoss, lengthOf, maxLevel, pathOf, statsOf,
  type Craft, type EnemyKind, type WeatherId, type HeroId, type HeroLevel, type PathId, type ReactionId, type RelicId, type TowerKind, type TowerLevel, type TowerStats,
} from "../config/gameData";
import { GRASS, MAPS, ROAD, ROCK, SHARED, fieldFor, type Field, type Way, type MapId } from "../config/maps";
import { UNREACHABLE, cellAt, cellX, cellY, centerOf, measureDistances, nextCell, spotOn, traceRoute, type Spot } from "./paths";

/** Everything that has to be agreed on before the first tick. */
export interface MatchSetup {
  map: MapId;
  players: number;
  /** Per player: weaker enemies from their own gate. */
  easy?: boolean[];
  /** Per player: who they bring. The Warden if nobody chose. */
  heroes?: HeroId[];
  /** Any whole number. It decides which relics are offered. */
  seed?: number;
  /** Whether each wave's weather changes the battle. */
  weather?: boolean;
}

export const SOLO: MatchSetup = { map: "open", players: 1 };

export type Command =
  | { type: "build"; player: number; kind: TowerKind; x: number; y: number }
  /** `path` is the choice at the last level, where there is one. */
  | { type: "upgrade"; player: number; id: number; path?: PathId }
  | { type: "sell"; player: number; id: number }
  | { type: "callWave"; player: number }
  /** Makes your hero stronger. `level` is the one paid for, so two quick clicks buy it once. */
  | { type: "train"; player: number; level: number }
  /** Sends your hero to guard another cell. */
  | { type: "move"; player: number; x: number; y: number }
  /** Sends your hero to throw a saboteur off this tower, and back to their post afterwards. */
  | { type: "help"; player: number; id: number }
  /** Your hero's power, on a spot in field units. */
  | { type: "power"; player: number; x: number; y: number }
  /** Takes one of the relics you are offered. */
  | { type: "relic"; player: number; id: RelicId }
  | { type: "give"; player: number; to: number; amount: number }
  /** Sent by the relay when someone's connection drops or returns, never by a player. */
  | { type: "away"; player: number; away: boolean };

export interface Tower {
  id: number;
  kind: TowerKind;
  owner: number;
  /** Top left of its 2 × 2 cells. */
  x: number;
  y: number;
  level: number;
  /** What it became, once you chose. */
  path: PathId | null;
  /** All the gold in it, for the refund. */
  spent: number;
  /** Ticks until it can fire again. */
  wait: number;
  /** Shots since the last great spell. */
  charge: number;
  /** The last enemy it fired at (0 = none), so the picture can turn the barrel. */
  aim: number;
  /** Ticks it still shoots twice as fast, after a battle cry. */
  rally: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  /** The player whose gate it came through. They earn its gold, whoever stops it. */
  lane: number;
  wave: number;
  health: number;
  maxHealth: number;
  /** Walking from the center of one cell to the center of another. */
  from: number;
  to: number;
  walked: number;
  stepLength: number;
  /** On a way with points (a road or a flight): the point it left last. Then it doesn't use the cells above. */
  leg: number;
  /** Where it is now, and where it was a tick ago (for smooth drawing). */
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  slow: number;
  slowTicks: number;
  /** Damage per beat, how long it still burns, and how far that jumps to others. */
  burn: number;
  burnTicks: number;
  spread: number;
  /** Ice hits so far, ticks it stays frozen, ticks it can't be frozen again, and what it does to others when it bursts. */
  chill: number;
  frozen: number;
  firm: number;
  shatter: number;
  stunned: number;
  /** Ticks it stays where it is because a hero holds it. */
  held: number;
  /** Ticks it still runs faster because a Warlord roared. */
  rush: number;
  /** Damage already flying toward it, so towers don't waste shots. */
  incoming: number;
  /** The tower a saboteur is after (0 = none), and whether it has been up on one already. */
  goal: number;
  hasClimbed: boolean;
}

/** A saboteur on a tower. Until it is back on the road, nothing can hit it but a hero. */
export interface Climber {
  enemy: Enemy;
  tower: number;
  /** Ticks since it left the road, and how long it stays up there if nobody comes. */
  ticks: number;
  stays: number;
}

export interface Shot {
  id: number;
  kind: TowerKind;
  level: number;
  path: PathId | null;
  /** The great spell of the last level. */
  isGreat: boolean;
  /** Shot by a hero, whose own numbers count. */
  hero: HeroId | null;
  /** Whose tower or hero fired it: their relics count. */
  owner: number;
  target: number;
  fromX: number;
  fromY: number;
  /** Follows the target until it lands. */
  toX: number;
  toY: number;
  ticks: number;
  ticksLeft: number;
}

/** Burning ground. */
export interface Fire {
  id: number;
  x: number;
  y: number;
  reach: number;
  burn: number;
  ticksLeft: number;
}

/** Arrows raining on a spot. */
export interface Rain {
  id: number;
  x: number;
  y: number;
  reach: number;
  damage: number;
  ticksLeft: number;
  /** Whose hero called it: their relics count. */
  player: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Guards a spot, and has a power to use now and then. */
export interface Hero {
  id: HeroId;
  /** Whose hero it is. */
  player: number;
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  level: number;
  health: number;
  /** Ticks until they stand again, 0 while they stand. */
  down: number;
  /** Ticks until the next blow or shot. */
  wait: number;
  /** Blows since the last sweep. */
  blows: number;
  /** Who they fight (0 = nobody). */
  aim: number;
  /** On the way to where the player sent them. Until they are there, they fight nobody. */
  isSent: boolean;
  /** Ticks until the power is ready. */
  recharge: number;
  /** The spot they guard, in field units. */
  post: Point;
  /** The tower they are helping (0 = none), and the post they left for it. */
  errand: number;
  leftPost: Point | null;
  /** In front of the crystal: the first post, and where they stand up again. */
  readonly home: Point;
  /** The way to the post, and to the last cell they had to walk around something for. Null = measure again. */
  wayToPost: Int32Array | null;
  wayRound: { to: number; way: Int32Array } | null;
}

interface ActiveWave {
  wave: number;
  /** Still to come through the gate: [group, how many of it have come]. */
  group: number;
  sent: number;
  wait: number;
  /** Ticks since it began, and when its saboteurs come through the gate. */
  age: number;
  raid: number[];
  hasRaided: boolean;
  /** Not yet dead or through, including those still to come. */
  left: number;
  /** Per player, whether this wave comes through their gate. */
  open: boolean[];
}

export type Phase = "ready" | "break" | "wave" | "won" | "lost";

/** Things worth showing. Never read by the rules. */
export type SimEvent =
  /** `struck`: the enemies it hurt, for lightning in the order it jumped. With `isThrough`, it flew on past the target. */
  | { type: "hit"; kind: TowerKind; shot: number; x: number; y: number; from: { x: number; y: number }; struck: number[]; /** How far a blast reaches. */ reach: number; isThrough: boolean; path: PathId | null; level: number; isGreat: boolean }
  /** A frozen enemy bursts. */
  | { type: "burst"; x: number; y: number; isUp: boolean }
  /** A hero strikes. */
  | { type: "blow"; player: number; x: number; y: number; struck: number[]; isSweep: boolean }
  /** A hero falls. With `isLastStand`, everyone close pays for it. */
  | { type: "fall"; player: number; x: number; y: number; isLastStand: boolean }
  | { type: "rise"; player: number }
  /** A hero uses their power. */
  | { type: "power"; player: number; hero: HeroId; x: number; y: number; from: Point; struck: number[] }
  /** One beat of a rain of arrows. */
  | { type: "rain"; x: number; y: number; reach: number; struck: number[] }
  /** Two kinds of towers did something together. `struck`: who felt it. */
  | { type: "reaction"; id: ReactionId; x: number; y: number; struck: number[] }
  | { type: "roar"; id: number; x: number; y: number }
  | { type: "kill"; kind: EnemyKind; x: number; y: number; gold: number; lane: number }
  | { type: "leak"; lives: number; lane: number }
  /** Everyone may choose a relic. */
  | { type: "offer" }
  | { type: "relic"; player: number; id: RelicId }
  /** A reaction explodes, with the Alchemist's stone. */
  | { type: "blast"; x: number; y: number }
  /** The first saboteur of a wave came through the gate. */
  | { type: "raid" }
  /** A saboteur is up and keeps the tower from shooting. */
  | { type: "sabotage"; tower: number; owner: number }
  /** And is off again. `isThrown`: a hero did it. */
  | { type: "freed"; tower: number; isThrown: boolean; enemy: number; x: number; y: number }
  /** The Warlord has seen enough, or has looked again and changed his mind. */
  | { type: "lesson"; craft: Craft; instead: Craft | null }
  /** The treasure got away. */
  | { type: "escape"; lane: number }
  | { type: "gift"; from: number; to: number; amount: number }
  | { type: "waveStart"; wave: number; bonus: number }
  | { type: "waveClear"; wave: number; bonus: number; interest: number[] };

export type Refusal =
  | "outside" | "road" | "theirLane" | "occupied" | "enemy" | "sealed" | "trapped" | "gold" | "over"
  | "missing" | "notYours" | "maxLevel" | "choose" | "chosen" | "noWalls" | "tooEarly" | "spawning" | "lastWave" | "voted"
  | "down" | "recharging" | "noWave";

export const TOWER_SIZE = 2;

const isWhole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

export class Sim {
  tick = 0;
  phase: Phase = "ready";
  readonly field: Field;
  readonly players: number;
  readonly startLives: number;
  lives: number;
  gold: number[];
  /** The last wave that started. */
  wave = 0;
  breakLeft = 0;
  kills = 0;
  towers: Tower[] = [];
  enemies: Enemy[] = [];
  shots: Shot[] = [];
  fires: Fire[] = [];
  rains: Rain[] = [];
  climbers: Climber[] = [];
  /** What hurt the enemies in the wave the Warlord watched, and what he made of it. */
  private readonly seen: Record<Craft, number> = { bolt: 0, cannon: 0, fire: 0, ice: 0, storm: 0 };
  /** The same for the one wave in which he looks again. Which one is a secret, and so is that he looked and learned nothing new. */
  private readonly seenAgain: Record<Craft, number> = { bolt: 0, cannon: 0, fire: 0, ice: 0, storm: 0 };
  private readonly secondLook: number;
  private hasLookedAgain = false;
  private hasChangedHisMind = false;
  lesson: Craft | null = null;
  /** Nothing hurt them so far, so he watches on. */
  private isStillWatching = false;
  /** The weather of every wave, the first one first. All clear without weather. */
  readonly forecast: readonly WeatherId[];
  /** How many saboteurs each wave brings per gate, from the first that can. A secret until they come. */
  private readonly raids: readonly number[];
  /** How often each reaction happened, for the end of the match. */
  readonly reactions: Record<ReactionId, number> = { current: 0, icebreaker: 0, wildfire: 0, flaming: 0 };
  /** Per player: the relics they have, those they can choose from now, and how many choices wait after that. */
  readonly relics: RelicId[][];
  readonly offers: RelicId[][];
  private readonly owed: number[];
  /** The state of the dice. Every roll moves them on. */
  private luck: number;
  /** One per player, in their order. */
  readonly heroes: Hero[];
  /** Where towers and rocks keep heroes from walking. Unlike the enemies, they may leave the road. */
  private readonly walls: Uint8Array;
  /** Who has lost their connection. */
  readonly away: boolean[];
  /** Who wants the next wave now. It starts when everyone present does. */
  readonly ready: boolean[];
  /** Where nobody can walk: rocks, towers, and on fixed maps everything but the road. */
  readonly blocked: Uint8Array;
  /** Where towers stand. */
  readonly taken: Uint8Array;
  distance: Int32Array;
  /** The way for those who fly where the map has no flight for them: straight over everything. */
  private readonly open: Uint8Array;
  private readonly airDistance: Int32Array;
  /** What happened in the latest tick. */
  events: SimEvent[] = [];

  private active: ActiveWave[] = [];
  private nextId = 1;
  private enemyById = new Map<number, Enemy>();

  constructor(readonly setup: MatchSetup = SOLO) {
    const { map, players } = setup;
    const field = (this.field = fieldFor(map, players));
    this.players = players;
    this.lives = this.startLives = RULES.startLives + RULES.livesPerExtraPlayer * (players - 1);
    this.gold = Array.from({ length: players }, () => RULES.startGold);
    this.away = this.gold.map(() => false);
    this.relics = this.gold.map(() => []);
    this.offers = this.gold.map(() => []);
    this.owed = this.gold.map(() => 0);
    this.luck = (setup.seed ?? 0) >>> 0;
    this.forecast = this.drawWeather(setup.weather === true);
    this.raids = this.dealRaids();
    this.secondLook = LESSON.again[this.roll(LESSON.again.length)]!;
    this.ready = this.gold.map(() => false);
    this.taken = new Uint8Array(field.ground.length);
    this.blocked = field.ground.map((g) => (g === ROCK || (field.isFixed && g !== ROAD) ? 1 : 0));
    this.distance = measureDistances(field, this.blocked);
    this.open = new Uint8Array(field.ground.length);
    this.airDistance = measureDistances(field, this.open);
    this.walls = field.ground.map((g) => (g === ROCK ? 1 : 0));
    this.heroes = this.gold.map((_, player): Hero => {
      const id = setup.heroes?.[player] ?? "warden";
      const home = this.findHome(player);
      return {
        id, player, ...home, lastX: home.x, lastY: home.y, level: 1, health: HEROES[id].levels[0]!.health,
        down: 0, wait: 0, blows: 0, aim: 0, isSent: false, recharge: 0, post: home, home, errand: 0, leftPost: null, wayToPost: null, wayRound: null,
      };
    });
  }

  private shuffle<T>(all: readonly T[]): T[] {
    const left = [...all];
    return all.map(() => left.splice(this.roll(left.length), 1)[0]!);
  }

  private dealRaids(): number[] {
    const raids = this.shuffle(SABOTAGE.deck);
    const early = raids.length - SABOTAGE.calm;
    const at = raids.indexOf(Math.max(...raids));
    if (at >= early) {
      const to = this.roll(early);
      [raids[at], raids[to]] = [raids[to]!, raids[at]!];
    }
    return raids;
  }

  private drawWeather(isOn: boolean): WeatherId[] {
    if (!isOn) return WAVES.map(() => "clear");
    const deck: WeatherId[] = [];
    return WAVES.map((_, i) => {
      if (hasBoss(i + 1)) return "rain";
      if (hasFlyers(i + 1)) return "snow";
      if (i === 0) return "clear"; // room to find your feet
      if (deck.length === 0) deck.push(...WEATHER_DECK);
      return deck.splice(this.roll(deck.length), 1)[0]!;
    });
  }

  /** On the road, two cells in front of the core. On the open field one, where nobody can build. Friends stand side by side. */
  private findHome(player: number): Point {
    const { field } = this;
    const way = traceRoute(field, this.blocked, this.distance);
    const cell = way.find((c) => this.distance[c]! <= (field.isFixed ? 20 : 10)) ?? field.core[0]!;
    const x = field.core.reduce((sum, c) => sum + this.centerX(c), 0);
    const aside = Math.trunc(((2 * player - this.players + 1) * CELL) / 2);
    return { x: Math.trunc(x / field.core.length) + aside, y: this.centerY(cell) };
  }

  // ── Questions the screen may ask ───────────────────────────────────────────

  get isOver(): boolean {
    return this.phase === "won" || this.phase === "lost";
  }

  get isBetweenWaves(): boolean {
    return this.phase === "ready" || this.phase === "break";
  }

  /** That of the wave that started last, and between waves that of the next, so you build for what's coming. */
  get weather(): WeatherId {
    return this.forecast[this.isBetweenWaves ? this.wave : this.wave - 1] ?? "clear";
  }

  /** What a tower can do right now, with the weather. */
  statsNow(kind: TowerKind, level: number, path: PathId | null): TowerLevel {
    const stats = statsOf(kind, level, path);
    const { weather } = this;
    if (weather === "clear" || kind === "wall") return stats;
    const sight = weather === "fog" && kind !== "cannon" ? -WEATHER.sight
      : kind !== "bolt" ? 0 : weather === "wind" ? -WEATHER.sight : weather === "sun" ? WEATHER.sight : 0;
    const isSlow = weather === "snow" && kind === "cannon";
    if (sight === 0 && !isSlow) return stats;
    return { ...stats, range: stats.range + sight, cooldown: isSlow ? Math.trunc((stats.cooldown * WEATHER.snowCannon) / 100) : stats.cooldown };
  }

  /** The saboteur that keeps this tower from shooting, if there is one. */
  saboteurOn(tower: number): Climber | undefined {
    return this.climbers.find((c) => c.tower === tower && c.ticks >= SABOTAGE.climb);
  }

  /** The closest cell from which a player's hero can throw someone off a tower. */
  spotBeside(player: number, tower: Tower): { x: number; y: number } | null {
    const hero = this.heroes[player]!;
    return this.bestBeside(tower, (x, y) => (x - hero.x) ** 2 + (y - hero.y) ** 2);
  }

  /** Of the cells beside a tower where a hero can stand, the one whose middle costs the least. */
  private bestBeside(tower: Tower, costOfSpot: (x: number, y: number) => number): { x: number; y: number } | null {
    const [middleX, middleY] = [towerCenter(tower.x), towerCenter(tower.y)];
    let best: { x: number; y: number } | null = null;
    let least = UNREACHABLE;
    for (let y = tower.y - 2; y <= tower.y + 3; y++) {
      for (let x = tower.x - 2; x <= tower.x + 3; x++) {
        const [cx, cy] = [x * CELL + CELL / 2, y * CELL + CELL / 2];
        if (!isWithin(cx - middleX, cy - middleY, SABOTAGE.help) || this.whyNotMove(x, y)) continue;
        const cost = costOfSpot(cx, cy);
        if (cost >= least) continue;
        least = cost;
        best = { x, y };
      }
    }
    return best;
  }

  /** Steps from a player's gate to the core, in cells. */
  routeLength(player = 0): number {
    const walk = this.field.walks[player];
    if (walk) return Math.round(walk.left[0]! / CELL);
    return Math.round(this.distance[this.field.gates[player]![0]!]! / 10);
  }

  /** The way from a player's gate, as spots one step apart. */
  routeSpots(player = 0): Spot[] {
    const { field } = this;
    const walk = field.walks[player];
    if (!walk) return traceRoute(field, this.blocked, this.distance, player).map((cell) => centerOf(field, cell));
    // Counted from the core, so roads that join share their spots.
    const steps = Math.trunc(walk.left[0]! / CELL);
    return Array.from({ length: steps + 1 }, (_, i) => spotOn(walk, (steps - i) * CELL));
  }

  enemy(id: number): Enemy | undefined {
    return this.enemyById.get(id);
  }

  towerAt(x: number, y: number): Tower | undefined {
    return this.towers.find((t) => x >= t.x && x < t.x + TOWER_SIZE && y >= t.y && y < t.y + TOWER_SIZE);
  }

  /** Why the ground can't take a tower here, whatever it costs. Null = it can. */
  whyNotHere(x: number, y: number, player = 0): Refusal | null {
    if (!isWhole(x) || !isWhole(y)) return "outside";
    const { field } = this;
    if (x < 0 || y < 0 || x + TOWER_SIZE > field.width || y + TOWER_SIZE > field.length) return "outside";
    const footprint = footprintOf(field, x, y);
    if (footprint.some((cell) => field.ground[cell] === ROCK)) return "outside";
    if (footprint.some((cell) => field.ground[cell] !== GRASS)) return "road";
    if (footprint.some((cell) => !this.mayUse(player, field.lane[cell]!))) return "theirLane";
    if (footprint.some((cell) => this.taken[cell])) return "occupied";
    if (field.isFixed) return null; // nothing built here can touch the road

    const walking = [...this.enemies, ...this.climbers.map((c) => c.enemy)].filter((e) => !ENEMIES[e.kind].flies);
    if (walking.some((e) => usesAny(field, e, footprint))) return "enemy";
    const distance = this.distancesWith(x, y);
    if (field.gates.some((gate) => distance[gate[0]!] === UNREACHABLE)) return "sealed";
    if (walking.some((e) => distance[e.to] === UNREACHABLE)) return "trapped";
    return null;
  }

  /** Your own lane, the shared ground, and the lane of a friend who dropped out. */
  private mayUse(player: number, lane: number): boolean {
    return lane === SHARED || lane === player || this.away[lane] === true;
  }

  whyNotBuild(player: number, kind: TowerKind, x: number, y: number): Refusal | null {
    if (this.isOver) return "over";
    if (typeof kind !== "string" || !Object.hasOwn(TOWERS, kind) || this.gold[player] === undefined) return "missing";
    const wall = this.wallFor(player, kind, x, y);
    if (!wall) {
      // On a fixed road there is nothing to wall in.
      if (kind === "wall" && this.field.isFixed) return "noWalls";
      const ground = this.whyNotHere(x, y, player);
      if (ground) return ground;
    }
    return this.gold[player] < this.priceOf(player, kind, x, y) ? "gold" : null;
  }

  /** Your own wall exactly here, which a real tower may replace. */
  wallFor(player: number, kind: TowerKind, x: number, y: number): Tower | undefined {
    return kind === "wall" ? undefined : this.towers.find((t) => t.kind === "wall" && t.owner === player && t.x === x && t.y === y);
  }

  /** What was paid for the wall counts. */
  priceOf(player: number, kind: TowerKind, x: number, y: number): number {
    return costOf(kind) - (this.wallFor(player, kind, x, y)?.spent ?? 0);
  }

  whyNotUpgrade(player: number, id: number, path?: PathId): Refusal | null {
    if (this.isOver) return "over";
    const tower = this.towers.find((t) => t.id === id);
    if (!tower) return "missing";
    if (tower.owner !== player) return "notYours";
    if (tower.level >= maxLevel(tower.kind)) return "maxLevel";
    if (hasChoice(tower) && !pathOf(tower.kind, path ?? null)) return "choose";
    // A second click on a choice, sent before the first one arrived, must not buy the next level.
    if (path && !hasChoice(tower)) return "chosen";
    return this.gold[player]! < this.upgradePrice(tower, path) ? "gold" : null;
  }

  whyNotTrain(player: number): Refusal | null {
    if (this.isOver) return "over";
    const hero = this.heroes[player]!;
    const next = HEROES[hero.id].levels[hero.level];
    if (!next) return "maxLevel";
    if (this.wave < next.from) return "tooEarly";
    return this.gold[player]! < next.cost ? "gold" : null;
  }

  hasRelic(player: number, id: RelicId): boolean {
    return this.relics[player]!.includes(id);
  }

  /** What the next level costs its owner. Before a choice is made, of the first one. */
  upgradePrice(tower: Tower, path?: PathId): number {
    const cost = upgradeCost(tower, path);
    return this.hasRelic(tower.owner, "seal") ? Math.trunc((cost * RELIC.seal) / 100) : cost;
  }

  /** Why no hero can guard this cell. */
  whyNotMove(x: number, y: number): Refusal | null {
    if (this.isOver) return "over";
    const { field } = this;
    if (!isWhole(x) || !isWhole(y) || x < 0 || y < 0 || x >= field.width || y >= field.length) return "outside";
    const cell = cellAt(field, x, y);
    if (field.ground[cell] === ROCK) return "outside";
    // For two on the open field, the first post is on the edge of the crystal's ground.
    return this.taken[cell] || (field.core.includes(cell) && !this.heroes.some((hero) => cell === this.cellOf(hero.home))) ? "occupied" : null;
  }

  /** Why the power can't be used, here or at all. */
  whyNotPower(player: number, at?: Point): Refusal | null {
    if (this.isOver) return "over";
    const hero = this.heroes[player]!;
    if (hero.down > 0) return "down";
    if (hero.recharge > 0) return "recharging";
    if (this.phase !== "wave") return "noWave";
    if (!at) return null;
    const { x, y } = at;
    if (!isWhole(x) || !isWhole(y) || x < 0 || y < 0 || x >= this.field.width * CELL || y >= this.field.length * CELL) return "outside";
    // The Warden has to land somewhere.
    if (hero.id !== "warden" || this.besideClimbed(player, at)) return null;
    return this.whyNotMove(Math.trunc(x / CELL), Math.trunc(y / CELL));
  }

  /** Where the Warden lands when he leaps at a tower that a saboteur is on. */
  private besideClimbed(player: number, { x, y }: Point): { x: number; y: number } | null {
    const tower = this.towerAt(Math.trunc(x / CELL), Math.trunc(y / CELL));
    return tower && this.climbers.some((c) => c.tower === tower.id) ? this.spotBeside(player, tower) : null;
  }

  whyNotSell(player: number, id: number): Refusal | null {
    if (this.isOver) return "over";
    const tower = this.towers.find((t) => t.id === id);
    if (!tower) return "missing";
    return tower.owner === player ? null : "notYours";
  }

  whyNotCall(player: number): Refusal | null {
    if (this.isOver) return "over";
    if (this.wave >= RULES.waves) return "lastWave";
    if (this.active.some((w) => w.group < WAVES[w.wave - 1]!.length || w.raid.length > 0)) return "spawning";
    return this.ready[player] ? "voted" : null;
  }

  /** Percent of the gold in it that a tower is still worth right now. */
  resaleOf(tower: Tower, level = tower.level): number {
    const worth = RULES.resale[Math.min(level, RULES.resale.length) - 1]!;
    return this.isBetweenWaves ? worth : Math.trunc((worth * RULES.refundDuringWave) / 100);
  }

  refundFor(tower: Tower): number {
    return Math.trunc((tower.spent * this.resaleOf(tower)) / 100);
  }

  /** The gold for calling the next wave right now. */
  get earlyBonus(): number {
    const ticks = this.phase === "wave" ? RULES.breakTicks : this.phase === "break" ? this.breakLeft : 0;
    return Math.ceil(ticks / TICKS_PER_SECOND) * RULES.earlyGoldPerSecond;
  }

  /** Distances as they would be with one more tower. */
  distancesWith(x: number, y: number): Int32Array {
    return measureDistances(this.field, this.blockedWith(x, y));
  }

  blockedWith(x: number, y: number): Uint8Array {
    const blocked = this.blocked.slice();
    for (const cell of footprintOf(this.field, x, y)) blocked[cell] = 1;
    return blocked;
  }

  // ── One tick ───────────────────────────────────────────────────────────────

  step(commands: readonly Command[] = []): void {
    this.events = [];
    if (this.isOver) return;
    for (const command of commands) this.obey(command);
    this.sendEnemies();
    this.moveEnemies();
    this.sabotage();
    if (this.lives <= 0) {
      this.lives = 0;
      this.phase = "lost";
    } else {
      this.landShots();
      this.sufferSpells();
      this.fireTowers();
      this.roar();
      this.sendHome();
      for (const hero of this.heroes) this.guard(hero);
      this.advanceWaves();
    }
    this.tick += 1;
  }

  /** Commands that make no sense are ignored: they may come from someone else's computer. */
  private obey(command: Command): void {
    if (typeof command !== "object" || command === null) return;
    const player = command.player;
    if (!isWhole(player) || this.gold[player] === undefined) return;
    switch (command.type) {
      case "build": {
        const { kind, x, y } = command;
        if (this.whyNotBuild(player, kind, x, y)) return;
        const cost = this.priceOf(player, kind, x, y);
        const wall = this.wallFor(player, kind, x, y);
        this.gold[player]! -= cost;
        if (wall) {
          // The way stays closed the whole time, so a maze never opens while you rebuild it.
          wall.kind = kind;
          wall.spent += cost;
          return;
        }
        this.towers.push({ id: this.nextId++, kind, owner: player, x, y, level: 1, path: null, spent: cost, wait: 0, charge: 0, aim: 0, rally: 0 });
        this.setGround(x, y, 1);
        return;
      }
      case "upgrade": {
        if (this.whyNotUpgrade(player, command.id, command.path)) return;
        const tower = this.towers.find((t) => t.id === command.id)!;
        const cost = this.upgradePrice(tower, command.path);
        this.gold[player]! -= cost;
        tower.spent += cost;
        if (hasChoice(tower)) tower.path = command.path!;
        tower.level += 1;
        return;
      }
      case "sell": {
        if (this.whyNotSell(player, command.id)) return;
        const tower = this.towers.find((t) => t.id === command.id)!;
        this.gold[player]! += this.refundFor(tower);
        this.towers = this.towers.filter((t) => t !== tower);
        this.setGround(tower.x, tower.y, 0);
        return;
      }
      case "callWave":
        if (this.whyNotCall(player)) return;
        this.ready[player] = true;
        this.startIfEveryoneIsReady();
        return;
      case "train": {
        const hero = this.heroes[player]!;
        if (command.level !== hero.level + 1 || this.whyNotTrain(player)) return;
        this.gold[player]! -= HEROES[hero.id].levels[hero.level]!.cost;
        grow(hero);
        // A wreath would be wasted now, so another relic takes its place.
        const at = this.offers[player]!.indexOf("laurel");
        const others = this.poolFor(player).filter((id) => !this.offers[player]!.includes(id));
        if (at >= 0 && !this.poolFor(player).includes("laurel") && others.length > 0) this.offers[player]![at] = others[this.roll(others.length)]!;
        return;
      }
      case "move": {
        const { x, y } = command;
        if (this.whyNotMove(x, y)) return;
        const hero = this.heroes[player]!;
        this.setPost(hero, cellAt(this.field, x, y));
        hero.errand = 0;
        hero.leftPost = null;
        if (hero.down === 0) hero.isSent = true;
        return;
      }
      case "help": {
        const tower = this.towers.find((t) => t.id === command.id);
        const spot = tower && this.climbers.some((c) => c.tower === tower.id) ? this.spotBeside(player, tower) : null;
        if (!tower || !spot) return;
        const hero = this.heroes[player]!;
        hero.leftPost ??= hero.post;
        hero.errand = tower.id;
        this.setPost(hero, cellAt(this.field, spot.x, spot.y));
        if (hero.down === 0) hero.isSent = true;
        return;
      }
      case "power": {
        const { x, y } = command;
        if (!this.whyNotPower(player, { x, y })) this.usePower(this.heroes[player]!, x, y);
        return;
      }
      case "relic": {
        const { id } = command;
        if (this.isOver || !this.offers[player]!.includes(id)) return;
        this.relics[player]!.push(id);
        this.offers[player] = [];
        if (id === "laurel") grow(this.heroes[player]!);
        if (id === "horn") this.heroes[player]!.recharge = Math.min(this.heroes[player]!.recharge, RELIC.horn);
        this.events.push({ type: "relic", player, id });
        this.offerRelics();
        return;
      }
      case "give": {
        const { to, amount } = command;
        if (!isWhole(to) || !isWhole(amount) || this.gold[to] === undefined || to === player) return;
        if (amount <= 0 || amount > this.gold[player]) return;
        this.gold[player]! -= amount;
        this.gold[to]! += amount;
        this.events.push({ type: "gift", from: player, to, amount });
        return;
      }
      case "away":
        this.away[player] = command.away === true;
        // Whoever stays decides again, so a short dropout never starts a wave by surprise.
        this.ready.fill(false);
    }
  }

  /** What a player could still use. */
  private poolFor(player: number): RelicId[] {
    const { id: hero, level } = this.heroes[player]!;
    return RELIC_IDS.filter((id) => !this.hasRelic(player, id) && !(id === "laurel" && !HEROES[hero].levels[level]));
  }

  /** Draws for everyone who may choose and has nothing in front of them. */
  private offerRelics(): void {
    this.owed.forEach((owed, player) => {
      if (owed === 0 || this.offers[player]!.length > 0) return;
      this.owed[player]! -= 1;
      const own = new Set<TowerKind | PathId>(this.towers.filter((t) => t.owner === player).flatMap((t) => (t.path ? [t.kind, t.path] : [t.kind])));
      const pool = this.poolFor(player);
      const draw = (from: RelicId[]) => {
        const id = from[this.roll(from.length)]!;
        pool.splice(pool.indexOf(id), 1);
        return id;
      };
      // One is always for a tower you have, so there is never nothing to like.
      const fitting = pool.filter((id) => RELICS[id].suits.some((it) => own.has(it)));
      const offer = fitting.length > 0 ? [draw(fitting)] : [];
      while (offer.length < RULES.relicChoices && pool.length > 0) offer.splice(this.roll(offer.length + 1), 0, draw(pool));
      this.offers[player] = offer;
    });
  }

  /** The same dice on every computer. */
  private roll(sides: number): number {
    this.luck = (Math.imul(this.luck, 1103515245) + 12345) >>> 0;
    return (this.luck >>> 8) % sides;
  }

  private startIfEveryoneIsReady(): void {
    if (this.ready.some((isReady, i) => isReady && !this.away[i]) && this.ready.every((isReady, i) => isReady || this.away[i])) {
      this.startWave(this.earlyBonus);
    }
  }

  private setGround(x: number, y: number, value: 0 | 1): void {
    for (const cell of footprintOf(this.field, x, y)) {
      this.taken[cell] = this.walls[cell] = value;
      if (!this.field.isFixed) this.blocked[cell] = value;
    }
    if (!this.field.isFixed) this.distance = measureDistances(this.field, this.blocked);
    for (const hero of this.heroes) {
      hero.wayToPost = hero.wayRound = null;
      if (this.taken[this.cellOf(hero.post)]) this.setPost(hero, this.nearestFree(hero));
    }
  }

  private setPost(hero: Hero, cell: number): void {
    hero.post = { x: this.centerX(cell), y: this.centerY(cell) };
    hero.wayToPost = null;
  }

  /** Where they move to when someone builds on their post. */
  private nearestFree({ post, home }: Hero): number {
    let best = this.cellOf(home);
    let nearest = UNREACHABLE;
    for (let cell = 0; cell < this.walls.length; cell++) {
      const gap = (this.centerX(cell) - post.x) ** 2 + (this.centerY(cell) - post.y) ** 2;
      if (gap >= nearest || this.whyNotMove(cellX(this.field, cell), cellY(this.field, cell))) continue;
      // Not into a corner of the maze that is closed off.
      if (!this.field.isFixed && this.distance[cell] === UNREACHABLE) continue;
      nearest = gap;
      best = cell;
    }
    return best;
  }

  private startWave(bonus: number): void {
    this.wave += 1;
    this.breakLeft = 0;
    this.phase = "wave";
    this.ready.fill(false);
    this.payEveryone(bonus);
    // Nobody should lose because a friend had to go: the gate of someone who is away stays shut.
    const open = this.away.map((isAway) => !isAway || !this.away.includes(false));
    const groups = WAVES[this.wave - 1]!;
    // Somewhere in the crowd, never first and never long after the last.
    const length = groups.reduce((sum, g) => sum + lengthOf(g), 0);
    const raid = Array.from({ length: this.raids[this.wave - SABOTAGE.from] ?? 0 }, () => Math.trunc(length / 10) + this.roll(Math.trunc((length * 9) / 10))).sort((a, b) => a - b);
    const left = (groups.reduce((sum, g) => sum + g.count, 0) + raid.length) * open.filter(Boolean).length;
    // Calling his wave early doesn't keep him from what the last one showed.
    if (this.wave === LESSON.strikes) for (const { wave } of this.active) this.hearScouts(wave);
    this.active.push({ wave: this.wave, group: 0, sent: 0, wait: 0, age: 0, raid, hasRaided: false, left, open });
    this.events.push({ type: "waveStart", wave: this.wave, bonus });
  }

  /** What the Warlord's scouts tell him about a wave that is over. */
  private hearScouts(wave: number): void {
    const strongest = (seen: Record<Craft, number>) => {
      const most = Math.max(...CRAFTS.map((craft) => seen[craft]));
      return most > 0 ? CRAFTS.find((craft) => seen[craft] === most)! : null;
    };
    if (!this.lesson) {
      if (wave < LESSON.until) return;
      this.lesson = strongest(this.seen);
      this.isStillWatching = this.lesson === null;
      if (this.lesson) this.events.push({ type: "lesson", craft: this.lesson, instead: null });
    } else if (wave === this.secondLook && !this.hasLookedAgain) {
      this.hasLookedAgain = true;
      const craft = strongest(this.seenAgain);
      if (!craft || this.seenAgain[craft] === this.seenAgain[this.lesson]) return;
      this.events.push({ type: "lesson", craft, instead: this.lesson });
      this.lesson = craft;
      this.hasChangedHisMind = true;
    }
  }

  /** Whether nothing can change what his army wears any more, as far as players can know. */
  get isLessonFinal(): boolean {
    return this.hasChangedHisMind || this.wave >= LESSON.strikes || (this.wave === LESSON.strikes - 1 && this.isBetweenWaves);
  }

  private payEveryone(gold: number): void {
    for (let i = 0; i < this.gold.length; i++) this.gold[i]! += gold;
  }

  /** While someone is away, their lane's gold goes to whoever is holding it for them. */
  private shareAmongPresent(gold: number): void {
    const present = this.gold.map((_, i) => i).filter((i) => !this.away[i]);
    present.forEach((player, i) => {
      this.gold[player]! += Math.trunc(gold / present.length) + (i < gold % present.length ? 1 : 0);
    });
  }

  private sendEnemies(): void {
    for (const active of this.active) {
      active.age += 1;
      while (active.raid.length > 0 && active.raid[0]! <= active.age) {
        active.raid.shift();
        if (!active.hasRaided) this.events.push({ type: "raid" });
        active.hasRaided = true;
        for (let lane = 0; lane < this.players; lane++) if (active.open[lane]) this.spawn("saboteur", active.wave, lane);
      }
      const groups = WAVES[active.wave - 1]!;
      const group = groups[active.group];
      if (!group) continue;
      if (active.wait > 0) {
        active.wait -= 1;
        continue;
      }
      for (let lane = 0; lane < this.players; lane++) if (active.open[lane]) this.spawn(group.kind, active.wave, lane);
      active.sent += 1;
      active.wait = group.gap - 1;
      if (active.sent >= group.count) {
        active.wait += group.lull ?? 0;
        active.group += 1;
        active.sent = 0;
      }
    }
  }

  private spawn(kind: EnemyKind, wave: number, lane: number): void {
    const id = this.nextId++;
    const gate = this.field.gates[lane]!;
    const cell = gate[Math.trunc(id / this.players) % gate.length]!;
    const map = MAPS[this.field.map];
    const percent = map.health[this.players - 1]! * (ENEMIES[kind].flies ? map.flyerHealth[this.players - 1]! : 100);
    const ease = this.setup.easy?.[lane] ? RULES.easyHealth : 100;
    const health = Math.trunc((healthInWave(kind, wave) * percent * ease) / 1_000_000);
    const start = this.wayFor(kind, lane)?.points[0];
    const x = start?.x ?? this.centerX(cell);
    const y = start?.y ?? this.centerY(cell);
    const enemy: Enemy = {
      id, kind, lane, wave, health, maxHealth: health,
      from: cell, to: cell, walked: 0, stepLength: 0, leg: 0,
      x, y, lastX: x, lastY: y, slow: 0, slowTicks: 0,
      burn: 0, burnTicks: 0, spread: 0, chill: 0, frozen: 0, firm: 0, shatter: 0, stunned: 0, held: 0, rush: 0, incoming: 0, goal: 0, hasClimbed: false,
    };
    this.enemies.push(enemy);
    this.enemyById.set(id, enemy);
  }

  private moveEnemies(): void {
    const through: Enemy[] = [];
    for (const enemy of this.enemies) {
      enemy.lastX = enemy.x;
      enemy.lastY = enemy.y;
      let walk = ENEMIES[enemy.kind].speed;
      if (enemy.slowTicks > 0) {
        walk = Math.trunc((walk * (100 - enemy.slow)) / 100);
        enemy.slowTicks -= 1;
        if (enemy.slowTicks === 0) enemy.slow = enemy.chill = 0;
      }
      if (enemy.rush > 0) {
        walk = Math.trunc((walk * (100 + ROAR.faster)) / 100);
        enemy.rush -= 1;
      }
      if (enemy.frozen > 0 || enemy.stunned > 0 || enemy.held > 0) walk = 0;
      if (enemy.held > 0) enemy.held -= 1;
      enemy.walked += walk;
      const way = this.wayOf(enemy);
      if (way) {
        if (this.follow(enemy, way)) through.push(enemy);
        continue;
      }
      while (enemy.walked >= enemy.stepLength) {
        if (this.field.core.includes(enemy.to)) {
          through.push(enemy);
          break;
        }
        enemy.walked -= enemy.stepLength;
        enemy.from = enemy.to;
        enemy.to = ENEMIES[enemy.kind].flies ? nextCell(this.field, this.open, this.airDistance, enemy.from)
          : nextCell(this.field, this.blocked, this.distance, enemy.from);
        enemy.stepLength = stepLength(this.field, enemy.from, enemy.to);
      }
      const part = Math.min(enemy.walked, enemy.stepLength);
      const span = Math.max(1, enemy.stepLength);
      const { from, to } = enemy;
      enemy.x = this.centerX(from) + Math.trunc(((this.centerX(to) - this.centerX(from)) * part) / span);
      enemy.y = this.centerY(from) + Math.trunc(((this.centerY(to) - this.centerY(from)) * part) / span);
    }
    for (const enemy of through) {
      const lives = ENEMIES[enemy.kind].lives;
      this.lives -= lives;
      this.events.push(lives > 0 ? { type: "leak", lives, lane: enemy.lane } : { type: "escape", lane: enemy.lane });
      this.remove(enemy);
    }
  }

  /** The line this enemy follows, if the map has one for it. Otherwise it walks from cell to cell. */
  wayOf(enemy: Enemy): Way | undefined {
    return this.wayFor(enemy.kind, enemy.lane);
  }

  private wayFor(kind: EnemyKind, lane: number): Way | undefined {
    return (ENEMIES[kind].flies ? this.field.flights : this.field.walks)[lane];
  }

  /** Moves it along its way. True when it reaches the core. */
  private follow(enemy: Enemy, { points, left }: Way): boolean {
    const last = points.length - 1;
    const lengthOf = (leg: number) => left[leg]! - left[leg + 1]!;
    while (enemy.leg < last && enemy.walked >= lengthOf(enemy.leg)) {
      enemy.walked -= lengthOf(enemy.leg);
      enemy.leg += 1;
    }
    const from = points[enemy.leg]!;
    const to = points[enemy.leg + 1];
    if (!to) {
      [enemy.x, enemy.y] = [from.x, from.y];
      return true;
    }
    enemy.x = from.x + Math.trunc(((to.x - from.x) * enemy.walked) / lengthOf(enemy.leg));
    enemy.y = from.y + Math.trunc(((to.y - from.y) * enemy.walked) / lengthOf(enemy.leg));
    return false;
  }

  /** Saboteurs go for a tower near their road, climb it, and come down by themselves or head first. */
  private sabotage(): void {
    for (const enemy of [...this.enemies]) {
      if (enemy.kind !== "saboteur" || enemy.hasClimbed || enemy.held > 0 || enemy.frozen > 0 || enemy.stunned > 0) continue;
      let goal = this.towers.find((t) => t.id === enemy.goal);
      if (!goal && this.tick % 10 === 0) goal = this.pickTowerFor(enemy);
      enemy.goal = goal?.id ?? 0;
      if (!goal || !isWithin(enemy.x - towerCenter(goal.x), enemy.y - towerCenter(goal.y), SABOTAGE.reach)) continue;
      enemy.hasClimbed = true;
      enemy.incoming = 0;
      // Whatever is on its way to it hits the empty road.
      for (const shot of this.shots) if (shot.target === enemy.id) shot.target = 0;
      this.enemies = this.enemies.filter((e) => e !== enemy);
      this.enemyById.delete(enemy.id);
      this.climbers.push({ enemy, tower: goal.id, ticks: 0, stays: SABOTAGE.least + this.roll(SABOTAGE.most - SABOTAGE.least + 1) });
    }
    for (const climber of [...this.climbers]) {
      const tower = this.towers.find((t) => t.id === climber.tower);
      climber.ticks += 1;
      if (!tower) {
        this.comeDown(climber, false);
        continue;
      }
      if (climber.ticks < SABOTAGE.climb) continue;
      if (climber.ticks === SABOTAGE.climb) this.events.push({ type: "sabotage", tower: tower.id, owner: tower.owner });
      const [x, y] = [towerCenter(tower.x), towerCenter(tower.y)];
      if (this.heroes.some((h) => h.down === 0 && isWithin(h.x - x, h.y - y, SABOTAGE.help))) this.comeDown(climber, true);
      else if (climber.ticks >= SABOTAGE.climb + climber.stays) this.comeDown(climber, false);
    }
  }

  /** Once nobody is on the tower any more, whoever came to help goes back. */
  private sendHome(): void {
    for (const hero of this.heroes) {
      if (hero.errand === 0 || this.climbers.some((c) => c.tower === hero.errand)) continue;
      hero.post = hero.leftPost!; // exactly, for the first post lies between two cells
      hero.wayToPost = null;
      hero.errand = 0;
      hero.leftPost = null;
      if (this.taken[this.cellOf(hero.post)]) this.setPost(hero, this.nearestFree(hero));
      if (hero.down === 0) hero.isSent = true;
    }
  }

  /** One of those still ahead that no other saboteur is after. The more gold is in a tower, the more likely it is the one. */
  private pickTowerFor(enemy: Enemy): Tower | undefined {
    const taken = new Set([...this.enemies.filter((e) => e !== enemy).map((e) => e.goal), ...this.climbers.map((c) => c.tower)]);
    const left = this.wayLeft(enemy);
    const { field } = this;
    const walk = field.walks[enemy.lane];
    const ahead = this.routeSpots(enemy.lane).filter((spot, i, all) => (walk ? (all.length - 1 - i) * CELL <= left : this.distance[this.cellOf(spot)]! <= this.distance[enemy.to]!));
    const near = this.towers.filter((t) => t.kind !== "wall" && !taken.has(t.id)
      && ahead.some((spot) => isWithin(spot.x - towerCenter(t.x), spot.y - towerCenter(t.y), SABOTAGE.reach - CELL / 5)));
    if (near.length === 0) return undefined;
    let dice = this.roll(near.reduce((sum, t) => sum + t.spent, 0));
    return near.find((t) => (dice -= t.spent) < 0);
  }

  /** Back on the road, where it left it. */
  private comeDown(climber: Climber, isThrown: boolean): void {
    const { enemy, tower } = climber;
    this.climbers = this.climbers.filter((c) => c !== climber);
    this.enemies.push(enemy);
    this.enemies.sort((a, b) => a.id - b.id);
    this.enemyById.set(enemy.id, enemy);
    enemy.goal = 0;
    this.events.push({ type: "freed", tower, isThrown, enemy: enemy.id, x: enemy.x, y: enemy.y });
    if (!isThrown) return;
    enemy.stunned = SABOTAGE.stunTicks;
    this.hurt(enemy, Math.trunc((enemy.maxHealth * SABOTAGE.fall) / 100));
  }

  private remove(enemy: Enemy): void {
    this.enemies = this.enemies.filter((e) => e !== enemy);
    this.enemyById.delete(enemy.id);
    const active = this.active.find((w) => w.wave === enemy.wave);
    if (active) active.left -= 1;
  }

  private landShots(): void {
    const landed: Shot[] = [];
    for (const shot of this.shots) {
      const target = this.enemyById.get(shot.target);
      if (target) {
        shot.toX = target.x;
        shot.toY = target.y;
      }
      shot.ticksLeft -= 1;
      if (shot.ticksLeft <= 0) landed.push(shot);
    }
    if (landed.length === 0) return;
    this.shots = this.shots.filter((s) => s.ticksLeft > 0);
    for (const shot of landed) this.land(shot);
  }

  private land(shot: Shot): void {
    const stats = this.withRelics(shot);
    const { isGreat } = shot;
    // What was announced when it was fired. Relics come on top when it lands.
    const target = this.enemyById.get(shot.target);
    if (target) target.incoming -= damageOf(shot);
    // Only heroes aim at someone on a tower. The hit throws them off, as if the hero stood beside it.
    const climber = this.climbers.find((c) => c.enemy.id === shot.target);
    if (climber) {
      climber.enemy.incoming -= damageOf(shot);
      this.comeDown(climber, true);
    }
    const damage = isGreat ? stats.greatDamage : stats.damage;
    const before = this.events.length;

    const splash = isGreat ? stats.greatSplash : stats.splash;
    const isLow = this.isLow(shot.kind, shot.owner);
    const struck = splash > 0 ? this.enemies.filter((e) => !(isLow && ENEMIES[e.kind].flies) && isWithin(e.x - shot.toX, e.y - shot.toY, splash))
      : stats.jumps > 0 ? this.jump(shot, target, stats)
      : stats.pierce > 0 ? this.enemies.filter((e) => e === target || isOnLine(e, shot, stats.range, stats.pierce))
      : target ? [target] : [];
    const isBroken = this.react(shot, struck);
    this.events.push({
      type: "hit", kind: shot.kind, shot: shot.id, x: shot.toX, y: shot.toY, from: { x: shot.fromX, y: shot.fromY },
      struck: struck.map((e) => e.id), reach: splash, isThrough: stats.pierce > 0, path: shot.path, level: shot.level, isGreat,
    });
    if (isGreat && stats.groundTicks > 0) {
      this.fires.push({ id: this.nextId++, x: shot.toX, y: shot.toY, reach: splash, burn: stats.burn, ticksLeft: stats.groundTicks });
    }
    const hasReacted = this.events.slice(before).some((e) => e.type === "reaction");
    let hurt = damage;
    for (const enemy of struck) {
      const isFresh = shot.kind === "bolt" && enemy.health === enemy.maxHealth && this.hasRelic(shot.owner, "hunter");
      this.enchant(enemy, stats, isGreat);
      const percent = isFresh ? RELIC.hunter : isBroken.includes(enemy) ? REACT.icebreaker : 100;
      this.hurt(enemy, Math.trunc((hurt * percent) / 100), craftOf(shot));
      if (stats.jumps > 0 && !isGreat && !this.hasRelic(shot.owner, "glass")) hurt = Math.trunc((hurt * JUMP_KEEPS) / 100);
    }
    if (hasReacted) this.explode(shot.owner, shot.toX, shot.toY);
  }

  /** After a reaction, with the Alchemist's stone. */
  private explode(owner: number, x: number, y: number): void {
    if (!this.hasRelic(owner, "stone")) return;
    const close = this.enemies.filter((e) => isWithin(e.x - x, e.y - y, RELIC.stoneReach));
    this.events.push({ type: "blast", x, y });
    for (const enemy of close) this.hurt(enemy, RELIC.stone);
  }

  /** What a shot does with the relics of whoever fired it. */
  private withRelics(shot: Shot): TowerStats {
    const stats = this.inWeather(statsFor(shot));
    const times = (value: number, percent: number) => Math.trunc((value * percent) / 100);
    if (shot.kind === "cannon" && this.hasRelic(shot.owner, "powder")) return { ...stats, splash: times(stats.splash, RELIC.powder), damage: times(stats.damage, RELIC.powderHurt) };
    if (stats.burn > 0 && this.hasRelic(shot.owner, "oil")) return { ...stats, burn: times(stats.burn, RELIC.oilHurt), burnTicks: times(stats.burnTicks, RELIC.oil), groundTicks: times(stats.groundTicks, RELIC.oil) };
    if (stats.slow > 0 && this.hasRelic(shot.owner, "winter")) return { ...stats, slowMax: stats.slowMax + RELIC.winterSlow, slowTicks: times(stats.slowTicks, RELIC.winter), freezeTicks: times(stats.freezeTicks, RELIC.winter) };
    if (stats.jumps > 0 && this.hasRelic(shot.owner, "glass")) return { ...stats, jumps: stats.jumps + RELIC.glass };
    return stats;
  }

  /** What the weather does to fire, ice and lightning. */
  private inWeather(stats: TowerStats): TowerStats {
    const half = (value: number, percent: number) => Math.trunc((value * percent) / 100);
    switch (this.weather) {
      case "sun": return stats.slow > 0 ? { ...stats, slowTicks: half(stats.slowTicks, WEATHER.sunIce), freezeTicks: half(stats.freezeTicks, WEATHER.sunIce) } : stats;
      case "rain":
        if (stats.burn > 0) return { ...stats, burnTicks: half(stats.burnTicks, WEATHER.rainFire), groundTicks: half(stats.groundTicks, WEATHER.rainFire) };
        return stats.jumps > 0 ? { ...stats, jumps: stats.jumps + WEATHER.rainJumps } : stats;
      case "snow": return stats.freezeAfter > 1 ? { ...stats, freezeAfter: stats.freezeAfter - WEATHER.snowFreeze } : stats;
      case "wind": return stats.burn > 0 ? { ...stats, spread: Math.max(stats.spread, WEATHER.windSpread) } : stats;
      default: return stats;
    }
  }

  /** How far their ice can slow, so it isn't done with an enemy too early. */
  private slowing<T extends TowerStats>(stats: T, owner: number): T {
    return stats.slow > 0 && this.hasRelic(owner, "winter") ? { ...stats, slowMax: stats.slowMax + RELIC.winterSlow } : stats;
  }

  private isLow(kind: TowerKind, owner: number): boolean {
    return TOWERS[kind].isGroundOnly === true && !this.hasRelic(owner, "falcon");
  }

  /** What a hit does together with what other towers left behind. Returns the frozen enemies a blast breaks. */
  private react(shot: Shot, struck: Enemy[]): Enemy[] {
    if (shot.kind === "cannon") {
      const heat = struck.reduce<Flame | undefined>((most, e) => hotter(most, e), undefined);
      const fresh = struck.filter((e) => e.burnTicks === 0);
      if (heat && fresh.length > 0) {
        for (const enemy of fresh) ignite(enemy, heat.burn, heat.burnTicks, 0);
        this.reacted("wildfire", shot.toX, shot.toY, fresh);
      }
      const frozen = struck.filter((e) => e.frozen > 0);
      if (frozen.length > 0) this.reacted("icebreaker", shot.toX, shot.toY, frozen);
      return frozen;
    }
    if (shot.kind === "bolt" && struck.length > 0) {
      const fire = this.flameOn(shot);
      let fresh = fire ? struck.filter((e) => e.burnTicks === 0) : [];
      if (fire && fresh.length === 0) fresh = closestUnlit(this.enemies, shot.toX, shot.toY, REACT.flameLeap);
      if (fire && fresh.length > 0) {
        for (const enemy of fresh) ignite(enemy, fire.burn, fire.burnTicks, 0);
        this.reacted("flaming", shot.toX, shot.toY, fresh);
      }
    }
    return [];
  }

  private reacted(id: ReactionId, x: number, y: number, struck: Enemy[]): void {
    this.reactions[id] += 1;
    this.events.push({ type: "reaction", id, x, y, struck: struck.map((e) => e.id) });
  }

  /** The hottest fire on an arrow's way: burning ground, or a burning enemy it flies past or hits. */
  flameOn(shot: Shot): Flame | undefined {
    let hottest: Flame | undefined;
    for (const { x, y, reach, burn, ticksLeft } of this.fires) {
      if (isPassing(shot, x, y, reach)) hottest = hotter(hottest, { burn, burnTicks: ticksLeft });
    }
    for (const enemy of this.enemies) {
      if (enemy.burnTicks > 0 && isPassing(shot, enemy.x, enemy.y, REACT.flameReach)) hottest = hotter(hottest, enemy);
    }
    return hottest;
  }

  /** Lightning: from the target to the nearest one it hasn't touched yet, and on from there. */
  private jump(shot: Shot, target: Enemy | undefined, { jumps, riverJumps, jumpRange }: TowerStats): Enemy[] {
    const struck: Enemy[] = target ? [target] : [];
    // On the fixed maps the road is a river, and everyone in it is wet.
    let left = jumps + (this.field.isFixed ? riverJumps : 0) + (target ? 0 : 1);
    let free = REACT.currentJumps;
    const usual = struck.length + left;
    const cold: Enemy[] = [];
    let isFar = false;
    let [x, y] = [shot.toX, shot.toY];
    while (left > 0 || free > 0) {
      const from = struck.at(-1);
      const isCold = from !== undefined && isChilled(from);
      let next: Enemy | undefined;
      let nearest = UNREACHABLE;
      for (const enemy of this.enemies) {
        const gap = (enemy.x - x) ** 2 + (enemy.y - y) ** 2;
        if (gap >= nearest || struck.includes(enemy)) continue;
        const isCurrent = isCold && isChilled(enemy);
        if (!isWithin(enemy.x - x, enemy.y - y, isCurrent ? REACT.currentRange : jumpRange)) continue;
        if (left === 0 && !isCurrent) continue;
        nearest = gap;
        next = enemy;
      }
      if (!next) break;
      const isCurrent = isCold && isChilled(next);
      if (isCurrent) cold.push(next);
      if (!isWithin(next.x - x, next.y - y, jumpRange)) isFar = true;
      if (isCurrent && free > 0) free -= 1;
      else left -= 1;
      struck.push(next);
      [x, y] = [next.x, next.y];
    }
    // Only when the cold really made a difference.
    if (isFar || struck.length > usual) this.reacted("current", shot.toX, shot.toY, cold);
    return struck;
  }

  /** What a hit leaves behind, besides damage. */
  private enchant(enemy: Enemy, stats: TowerStats, isGreat: boolean): void {
    if (stats.burn > 0) ignite(enemy, stats.burn, stats.burnTicks, stats.spread);
    const isBoss = enemy.kind === "boss";
    if (stats.slow > 0) {
      const isFurry = this.isReadyFor(enemy, "ice");
      const most = isFurry ? Math.trunc((stats.slowMax * this.softened(enemy, LESSON.slowing)) / 100) : stats.slowMax;
      const slow = Math.min(isBoss ? Math.min(BOSS_SLOW_MOST, most) : most, enemy.slow + stats.slow);
      enemy.slow = Math.max(enemy.slow, slow);
      enemy.slowTicks = Math.max(enemy.slowTicks, stats.slowTicks);
      if (stats.freezeAfter > 0 && !isBoss && !isFurry && enemy.frozen === 0 && enemy.firm === 0) {
        enemy.chill += 1;
        if (enemy.chill >= stats.freezeAfter) {
          enemy.chill = 0;
          enemy.frozen = stats.freezeTicks;
        }
      }
      if (enemy.frozen > 0) enemy.shatter = Math.max(enemy.shatter, stats.shatter);
    }
    if (isGreat && stats.stunTicks > 0 && !isBoss) enemy.stunned = Math.max(enemy.stunned, stats.stunTicks);
  }

  /** Burning, thawing and burning ground, once per tick. */
  private sufferSpells(): void {
    const isBeat = this.tick % BURN_BEAT === 0;
    for (const fire of this.fires) {
      fire.ticksLeft -= 1;
      if (!isBeat) continue;
      for (const enemy of this.enemies) {
        if (!ENEMIES[enemy.kind].flies && isWithin(enemy.x - fire.x, enemy.y - fire.y, fire.reach)) ignite(enemy, fire.burn, BURN_BEAT * 2, 0);
      }
    }
    this.fires = this.fires.filter((f) => f.ticksLeft > 0);

    for (const rain of this.rains) {
      rain.ticksLeft -= 1;
      if (rain.ticksLeft % HERO.rainBeat !== 0) continue;
      const { x, y, reach } = rain;
      const struck = this.enemies.filter((e) => isWithin(e.x - x, e.y - y, reach));
      this.events.push({ type: "rain", x, y, reach, struck: struck.map((e) => e.id) });
      // Each beat carries fire from someone who burns under the rain to one who doesn't.
      const fire = struck.reduce<Flame | undefined>((most, e) => hotter(most, e), undefined);
      const fresh = fire ? closestUnlit(struck, x, y, reach) : [];
      if (fire && fresh[0]) {
        ignite(fresh[0], fire.burn, fire.burnTicks, 0);
        this.reacted("flaming", fresh[0].x, fresh[0].y, fresh);
      }
      const isHunting = this.hasRelic(rain.player, "hunter");
      for (const enemy of struck) this.hurt(enemy, isHunting && enemy.health === enemy.maxHealth ? Math.trunc((rain.damage * RELIC.hunter) / 100) : rain.damage, "bolt");
      if (fire && fresh[0]) this.explode(rain.player, fresh[0].x, fresh[0].y);
    }
    this.rains = this.rains.filter((rain) => rain.ticksLeft > 0);

    if (isBeat) {
      // First see who is close to whom, then burn: the order they stand in must not matter.
      const caught: [Enemy, Enemy][] = [];
      for (const from of this.enemies) {
        if (from.burnTicks === 0 || from.spread === 0) continue;
        for (const to of this.enemies) {
          if (to.burnTicks === 0 && isWithin(to.x - from.x, to.y - from.y, from.spread)) caught.push([from, to]);
        }
      }
      // It spreads once, not from one to the next forever.
      for (const [from, to] of caught) ignite(to, from.burn, from.burnTicks, 0);
    }
    for (const enemy of [...this.enemies]) {
      if (!this.enemyById.has(enemy.id)) continue; // a burst just took it
      if (enemy.stunned > 0) enemy.stunned -= 1;
      if (enemy.firm > 0) enemy.firm -= 1;
      if (enemy.frozen > 0) {
        enemy.frozen -= 1;
        if (enemy.frozen === 0) {
          enemy.firm = FIRM_TICKS;
          this.burst(enemy);
        }
      }
      if (enemy.burnTicks === 0) continue;
      enemy.burnTicks -= 1;
      const { burn } = enemy;
      if (enemy.burnTicks === 0) enemy.burn = enemy.spread = 0;
      if (isBeat) this.hurt(enemy, burn, "fire");
    }
  }

  /** The ice around it flies apart and hurts everyone close, but not itself. */
  private burst(enemy: Enemy): void {
    const { shatter, x, y } = enemy;
    if (shatter === 0) return;
    enemy.shatter = 0;
    this.events.push({ type: "burst", x, y, isUp: ENEMIES[enemy.kind].flies === true });
    for (const other of this.enemies.filter((e) => e !== enemy && isWithin(e.x - x, e.y - y, SHATTER_REACH))) this.hurt(other, shatter, "ice");
  }

  /** Whether this one came prepared for what you do best. */
  isReadyFor(enemy: Pick<Enemy, "wave">, craft: Craft | null): boolean {
    return craft !== null && craft === this.lesson && enemy.wave === LESSON.strikes;
  }

  /** On Easy, being ready helps them only half as much. */
  private softened(enemy: Enemy, percent: number): number {
    return this.setup.easy?.[enemy.lane] ? 100 - Math.trunc(((100 - percent) * LESSON.easy) / 100) : percent;
  }

  private hurt(enemy: Enemy, full: number, craft: Craft | null = null): void {
    if (!this.enemyById.has(enemy.id)) return;
    const damage = craft && this.isReadyFor(enemy, craft) ? Math.trunc((full * this.softened(enemy, GEAR[craft].through)) / 100) : full;
    if (craft) {
      const counts = Math.min(damage, enemy.health);
      if (!this.lesson && enemy.wave >= LESSON.from && (enemy.wave <= LESSON.until || this.isStillWatching)) this.seen[craft] += counts;
      if (enemy.wave === this.secondLook && !this.hasLookedAgain) this.seenAgain[craft] += counts;
    }
    enemy.health -= damage;
    if (enemy.health <= 0) this.kill(enemy);
  }

  private kill(enemy: Enemy): void {
    const gold = ENEMIES[enemy.kind].gold + (this.hasRelic(enemy.lane, "coin") ? RELIC.coin : 0);
    this.kills += 1;
    if (this.away[enemy.lane] && this.away.includes(false)) this.shareAmongPresent(gold);
    else this.gold[enemy.lane]! += gold;
    this.events.push({ type: "kill", kind: enemy.kind, x: enemy.x, y: enemy.y, gold, lane: enemy.lane });
    this.remove(enemy);
    this.burst(enemy); // only if it was frozen by a mage of the last level
  }

  private fireTowers(): void {
    for (const tower of this.towers) {
      const pace = tower.rally > 0 ? 2 : 1;
      if (tower.rally > 0) tower.rally -= 1;
      if (tower.wait > 0) {
        tower.wait = Math.max(0, tower.wait - pace);
        continue;
      }
      if (tower.kind === "wall" || this.saboteurOn(tower.id)) continue;
      const stats = this.statsNow(tower.kind, tower.level, tower.path);
      const [x, y] = [towerCenter(tower.x), towerCenter(tower.y)];
      const targets = this.chooseTargets(x, y, this.slowing(stats, tower.owner), this.isLow(tower.kind, tower.owner));
      if (targets.length === 0) continue;
      const isGreat = stats.greatEvery > 0 && tower.charge >= stats.greatEvery - 1;
      tower.charge = isGreat || stats.greatEvery === 0 ? 0 : tower.charge + 1;
      for (const target of targets) this.shoot(x, y, { kind: tower.kind, level: tower.level, path: tower.path, isGreat, hero: null, owner: tower.owner }, stats, target);
      tower.aim = targets[0]!.id;
      tower.wait = Math.trunc((stats.cooldown * 100) / (100 + this.fasterAt(x, y))) - 1;
    }
  }

  /** The help of the best Captain close by, in percent. */
  private fasterAt(x: number, y: number): number {
    let faster = 0;
    for (const hero of this.heroes) {
      if (hero.down === 0 && isWithin(hero.x - x, hero.y - y, HERO.aura)) faster = Math.max(faster, this.heroStats(hero).faster);
    }
    return faster;
  }

  /** One tick of a hero: they meet whoever comes close to their post, or shoot from it. */
  private guard(hero: Hero): void {
    const { post, home } = hero;
    hero.lastX = hero.x;
    hero.lastY = hero.y;
    if (hero.recharge > 0) hero.recharge -= 1;
    const stats = this.heroStats(hero);
    if (hero.down > 0) {
      hero.down -= 1;
      if (hero.down > 0) return;
      Object.assign(hero, { ...home, lastX: home.x, lastY: home.y, health: stats.health, wait: 0, blows: 0, aim: 0 });
      this.events.push({ type: "rise", player: hero.player });
      return;
    }
    if (hero.wait > 0) hero.wait -= 1;
    const canWalk = hero.wait <= stats.cooldown - HERO.swing;
    if (hero.isSent) {
      hero.aim = 0;
      if (canWalk) this.walk(hero, post);
      hero.isSent = hero.x !== post.x || hero.y !== post.y;
      return;
    }
    if (HEROES[hero.id].shot) return this.shootFrom(hero, stats, canWalk);
    // A silenced tower comes before any fight. Once they stand beside it, `sabotage` throws the saboteur off.
    const rescue = this.rescueFor(hero);
    if (rescue) {
      hero.aim = rescue.climber.enemy.id;
      if (canWalk) this.walk(hero, rescue.spot);
      return;
    }
    const coming = this.enemies.filter((e) => this.isTheirsToMeet(hero, e))
      .sort((a, b) => this.wayLeft(a) - this.wayLeft(b) || a.id - b.id);
    const near = coming.filter((e) => isWithin(e.x - hero.x, e.y - hero.y, stats.range));
    hero.aim = (near[0] ?? coming[0])?.id ?? 0;
    if (near.length === 0) {
      // They finish their blow before they move on.
      if (canWalk) this.walk(hero, coming[0] ?? post);
      if (coming.length === 0 && this.tick % BURN_BEAT === 0) {
        hero.health = Math.min(stats.health, hero.health + Math.ceil(stats.health / 40));
      }
      return;
    }
    // Two heroes side by side stop twice as many, not the same ones.
    for (const enemy of near.filter((e) => e.held < 2).slice(0, stats.holds)) {
      enemy.held = 2; // until they decide again on the next tick
      const isAwake = enemy.frozen === 0 && enemy.stunned === 0;
      if (isAwake && (this.tick + enemy.id) % TICKS_PER_SECOND === 0) {
        hero.health -= Math.trunc((ENEMIES[enemy.kind].blow * (100 + BLOW_GROWTH * (enemy.wave - 1))) / 100);
      }
    }
    if (hero.health <= 0) return this.fall(hero, stats.lastStand);
    if (hero.wait > 0) return;
    const isSweep = stats.sweepEvery > 0 && hero.blows >= stats.sweepEvery - 1;
    hero.blows = isSweep || stats.sweepEvery === 0 ? 0 : hero.blows + 1;
    hero.wait = stats.cooldown;
    const struck = isSweep ? this.closeTo(hero) : [near[0]!];
    this.events.push({ type: "blow", player: hero.player, x: near[0]!.x, y: near[0]!.y, struck: struck.map((e) => e.id), isSweep });
    for (const enemy of struck) this.hurt(enemy, stats.damage);
  }

  /** The silenced tower a hero can reach on foot without going farther from their post than for a fight. */
  private rescueFor(hero: Hero): { climber: Climber; spot: Point } | null {
    const { post } = hero;
    for (const climber of this.climbers) {
      const tower = this.towers.find((t) => t.id === climber.tower);
      if (!tower || !this.saboteurOn(tower.id)) continue;
      const way = (hero.wayToPost ??= measureDistances(this.field, this.walls, [this.cellOf(post)]));
      // Measured from the post, so they don't change their mind on the way.
      const cell = this.bestBeside(tower, (x, y) => {
        const far = way[this.cellOf({ x, y })]!;
        return isWithin(x - post.x, y - post.y, HERO.guards) && far * (CELL / 10) <= HERO.detour ? far : UNREACHABLE;
      });
      if (cell) return { climber, spot: { x: cell.x * CELL + CELL / 2, y: cell.y * CELL + CELL / 2 } };
    }
    return null;
  }

  /** The saboteurs on silenced towers in range that no shot is on its way to yet: one is enough to throw them off. */
  private climbersInRange({ x, y }: Point, range: number): { enemy: Enemy; at: Point }[] {
    return this.climbers.flatMap(({ enemy, tower: id }) => {
      const tower = this.towers.find((t) => t.id === id);
      if (!tower || !this.saboteurOn(id) || enemy.incoming > 0) return [];
      const at = { x: towerCenter(tower.x), y: towerCenter(tower.y) };
      return isWithin(at.x - x, at.y - y, range) ? [{ enemy, at }] : [];
    });
  }

  /** A bow or a staff reaches those who fly, too, and saboteurs on a tower before anyone else. */
  private shootFrom(hero: Hero, stats: HeroLevel, canWalk: boolean): void {
    if (canWalk && (hero.x !== hero.post.x || hero.y !== hero.post.y)) {
      hero.aim = 0;
      return this.walk(hero, hero.post);
    }
    if (hero.wait > 0) return;
    const up = this.climbersInRange(hero, stats.range).slice(0, stats.arrows);
    const others = this.chooseTargets(hero.x, hero.y, this.slowing(stats, hero.player)).slice(0, stats.arrows - up.length);
    const targets = [...up, ...others.map((enemy) => ({ enemy, at: enemy }))];
    hero.aim = targets[0]?.enemy.id ?? 0;
    if (targets.length === 0) return;
    hero.wait = stats.cooldown;
    const { kind, path } = HEROES[hero.id].shot!;
    for (const { enemy, at } of targets) this.shoot(hero.x, hero.y, { kind, level: hero.level, path, isGreat: false, hero: hero.id, owner: hero.player }, stats, enemy, at);
  }

  /** How long a player's power takes to come back. */
  rechargeOf(player: number): number {
    return this.hasRelic(player, "horn") ? RELIC.horn : HERO.recharge;
  }

  private usePower(hero: Hero, x: number, y: number): void {
    const { powerDamage, powerTicks } = this.heroStats(hero);
    const { reach } = HEROES[hero.id].power;
    const from = { x: hero.x, y: hero.y };
    hero.recharge = this.rechargeOf(hero.player);
    let struck: Enemy[] = [];
    switch (hero.id) {
      case "warden": {
        const beside = this.besideClimbed(hero.player, { x, y });
        this.setPost(hero, beside ? cellAt(this.field, beside.x, beside.y) : this.cellOf({ x, y }));
        hero.errand = 0;
        hero.leftPost = null;
        ({ x, y } = hero.post);
        Object.assign(hero, { x, y, lastX: x, lastY: y, isSent: false });
        struck = this.enemies.filter((e) => !ENEMIES[e.kind].flies && isWithin(e.x - x, e.y - y, reach));
        for (const e of struck) if (e.kind !== "boss") e.stunned = Math.max(e.stunned, powerTicks);
        break;
      }
      case "huntress":
        this.rains.push({ id: this.nextId++, x, y, reach, damage: powerDamage, ticksLeft: powerTicks, player: hero.player });
        break;
      case "runekeeper":
        struck = this.enemies.filter((e) => isWithin(e.x - x, e.y - y, reach));
        for (const e of struck) {
          if (e.kind !== "boss") e.frozen = Math.max(e.frozen, powerTicks);
          else [e.slow, e.slowTicks] = [Math.max(e.slow, BOSS_SLOW_MOST), Math.max(e.slowTicks, powerTicks)];
        }
        break;
      case "captain":
        for (const tower of this.towers) {
          if (isWithin(towerCenter(tower.x) - x, towerCenter(tower.y) - y, reach)) tower.rally = Math.max(tower.rally, powerTicks);
        }
    }
    // Nobody stays on a tower through that.
    for (const climber of [...this.climbers]) {
      const tower = this.towers.find((t) => t.id === climber.tower);
      if (tower && isWithin(towerCenter(tower.x) - x, towerCenter(tower.y) - y, reach)) this.comeDown(climber, true);
    }
    this.events.push({ type: "power", player: hero.player, hero: hero.id, x, y, from, struck: struck.map((e) => e.id) });
    for (const enemy of struck) this.hurt(enemy, powerDamage);
  }

  private isTheirsToMeet(hero: Hero, enemy: Enemy): boolean {
    const { post, home } = hero;
    if (!isWithin(enemy.x - post.x, enemy.y - post.y, HERO.guards)) return false;
    // Those who fly only come down to the crystal.
    if (ENEMIES[enemy.kind].flies) return isWithin(enemy.x - home.x, enemy.y - home.y, HERO.guards);
    hero.wayToPost ??= measureDistances(this.field, this.walls, [this.cellOf(post)]);
    return hero.wayToPost[this.cellOf(enemy)]! * (CELL / 10) <= HERO.detour;
  }

  /** Enemies of all running waves that aren't dead or through yet, with those still to come. But not hidden saboteurs: how many there will be is a secret. */
  get enemiesLeft(): number {
    return this.active.reduce((sum, w) => sum + w.left - w.raid.length * w.open.filter(Boolean).length, 0);
  }

  /** Whether a Warlord is here, or about to come through the gate. */
  get isBossHere(): boolean {
    return this.enemies.some((e) => e.kind === "boss") || (this.phase === "wave" && hasBoss(this.wave));
  }

  heroStats(hero: Hero): HeroLevel {
    return HEROES[hero.id].levels[hero.level - 1]!;
  }

  private closeTo({ x, y }: Point): Enemy[] {
    return this.enemies.filter((e) => isWithin(e.x - x, e.y - y, HERO.sweep));
  }

  /** Straight there if nothing is in the way, or else around it. */
  private walk(hero: Hero, goal: Point): void {
    const to = this.isClear(hero, goal) ? goal : this.wayAround(hero, goal);
    const [dx, dy] = [to.x - hero.x, to.y - hero.y];
    const far = Math.floor(Math.sqrt(dx * dx + dy * dy));
    if (far === 0) return;
    const step = Math.min(HERO.speed, far);
    hero.x += Math.trunc((dx * step) / far);
    hero.y += Math.trunc((dy * step) / far);
  }

  private isClear(from: { x: number; y: number }, to: { x: number; y: number }): boolean {
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const checks = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (CELL / 10));
    for (let i = 0; i <= checks; i++) {
      const x = from.x + Math.trunc((dx * i) / Math.max(1, checks));
      const y = from.y + Math.trunc((dy * i) / Math.max(1, checks));
      if (this.walls[this.cellOf({ x, y })]) return false;
    }
    return true;
  }

  /** The middle of the next cell on their way. If towers have closed them in, they climb straight over them. */
  private wayAround(hero: Hero, goal: Point): Point {
    const { field, walls } = this;
    const here = this.cellOf(hero);
    const to = this.cellOf(goal);
    let way: Int32Array;
    if (to === this.cellOf(hero.post)) way = hero.wayToPost ??= measureDistances(field, walls, [to]);
    else {
      if (hero.wayRound?.to !== to) hero.wayRound = { to, way: measureDistances(field, walls, [to]) };
      way = hero.wayRound.way;
    }
    const next = nextCell(field, walls, way, here);
    return next === here ? goal : { x: this.centerX(next), y: this.centerY(next) };
  }

  private cellOf({ x, y }: { x: number; y: number }): number {
    return cellAt(this.field, Math.trunc(x / CELL), Math.trunc(y / CELL));
  }

  private fall(hero: Hero, lastStand: number): void {
    Object.assign(hero, { health: 0, aim: 0, isSent: false, down: HERO.downTicks });
    this.events.push({ type: "fall", player: hero.player, x: hero.x, y: hero.y, isLastStand: lastStand > 0 });
    if (lastStand === 0) return;
    for (const enemy of this.closeTo(hero)) {
      if (enemy.kind !== "boss") enemy.stunned = Math.max(enemy.stunned, HERO.stunTicks);
      this.hurt(enemy, lastStand);
    }
  }

  /** A Warlord drives on everyone around it. */
  private roar(): void {
    for (const boss of this.enemies) {
      if (boss.kind !== "boss" || (this.tick + boss.id) % ROAR.every !== 0) continue;
      for (const e of this.enemies) if (e !== boss && isWithin(e.x - boss.x, e.y - boss.y, ROAR.reach)) e.rush = ROAR.ticks;
      this.events.push({ type: "roar", id: boss.id, x: boss.x, y: boss.y });
    }
  }

  private shoot(x: number, y: number, by: Pick<Shot, "kind" | "level" | "path" | "isGreat" | "hero" | "owner">, stats: TowerStats, target: Enemy, at: Point = target): void {
    // Square roots are exact enough to be the same everywhere; sines and cosines are not.
    const reach = Math.floor(Math.sqrt((at.x - x) ** 2 + (at.y - y) ** 2));
    const ticks = by.isGreat ? stats.greatTicks : Math.max(1, Math.ceil(reach / stats.shotSpeed));
    const shot: Shot = {
      id: this.nextId++, ...by, target: target.id,
      fromX: x, fromY: y, toX: at.x, toY: at.y, ticks, ticksLeft: ticks,
    };
    this.shots.push(shot);
    target.incoming += damageOf(shot);
  }

  /** The enemies closest to the core, one per arrow. Fire and ice prefer those who don't burn or freeze yet. */
  private chooseTargets(x: number, y: number, { damage, range, burn, slow, slowMax, freezeAfter, arrows, arrowsPerEnemy }: TowerStats, isGroundOnly = false): Enemy[] {
    const near: { enemy: Enemy; score: number }[] = [];
    for (const enemy of this.enemies) {
      if (enemy.incoming >= enemy.health) continue;
      if (isGroundOnly && ENEMIES[enemy.kind].flies) continue;
      if (!isWithin(enemy.x - x, enemy.y - y, range)) continue;
      const isServed = (burn > 0 && enemy.burn >= burn && enemy.burnTicks > BURN_BEAT)
        || (slow > 0 && (enemy.frozen > 0 || (enemy.slow >= slowMax && (freezeAfter === 0 || enemy.firm > 0))));
      near.push({ enemy, score: this.wayLeft(enemy) + (isServed ? 1_000_000 : 0) });
    }
    // On a tie the one that came first goes first: the same order on every computer.
    near.sort((a, b) => a.score - b.score || a.enemy.id - b.enemy.id);
    const chosen: Enemy[] = [];
    for (let round = 0; round < arrowsPerEnemy; round++) {
      for (const { enemy } of near) {
        if (chosen.length >= arrows) return chosen;
        if (enemy.incoming + round * damage < enemy.health) chosen.push(enemy);
      }
    }
    return chosen;
  }

  private centerX(cell: number): number {
    return cellX(this.field, cell) * CELL + CELL / 2;
  }

  private centerY(cell: number): number {
    return cellY(this.field, cell) * CELL + CELL / 2;
  }

  private wayLeft(enemy: Enemy): number {
    const way = this.wayOf(enemy);
    if (way) return way.left[enemy.leg]! - enemy.walked;
    return (ENEMIES[enemy.kind].flies ? this.airDistance : this.distance)[enemy.to]! * (CELL / 10) + enemy.stepLength - enemy.walked;
  }

  private advanceWaves(): void {
    for (const active of this.active) {
      if (active.left > 0) continue;
      const bonus = RULES.clearBonus(active.wave);
      const interest = this.gold.map((gold, player) => {
        const [percent, most] = this.hasRelic(player, "purse") ? [RELIC.purse, RELIC.purseMost] : [RULES.interest, RULES.interestMost];
        return Math.min(most, Math.trunc((gold * percent) / 100));
      });
      interest.forEach((extra, i) => (this.gold[i]! += extra));
      this.payEveryone(bonus);
      this.events.push({ type: "waveClear", wave: active.wave, bonus, interest });
      if (this.wave < LESSON.strikes) this.hearScouts(active.wave);
      if (RULES.relicWaves.includes(active.wave)) {
        this.owed.forEach((_, player) => (this.owed[player]! += 1));
        this.offerRelics();
        this.events.push({ type: "offer" });
      }
    }
    this.active = this.active.filter((w) => w.left > 0);

    if (this.phase === "wave" && this.active.length === 0) {
      if (this.wave >= RULES.waves) {
        this.phase = "won";
      } else {
        this.phase = "break";
        this.breakLeft = RULES.breakTicks;
      }
    } else if (this.phase === "break") {
      this.breakLeft -= 1;
      if (this.breakLeft <= 0) this.startWave(0);
    }
  }

  // ── The fingerprint ────────────────────────────────────────────────────────

  /** One number that sums up the whole match. Two computers that agree on it agree on everything. */
  fingerprint(): number {
    let hash = 0x811c9dc5;
    const add = (n: number) => {
      hash = Math.imul(hash ^ (n | 0), 0x01000193);
      hash ^= hash >>> 15;
    };
    const addText = (text: string) => {
      for (let i = 0; i < text.length; i++) add(text.charCodeAt(i));
    };
    add(this.tick);
    addText(this.phase);
    [this.lives, this.wave, this.breakLeft, this.kills, this.nextId, ...this.gold, ...REACTION_IDS.map((id) => this.reactions[id])].forEach(add);
    add(this.luck);
    this.relics.forEach((all, i) => {
      add(this.owed[i]!);
      addText([...all, "/", ...this.offers[i]!].join());
    });
    this.away.forEach((a, i) => add((a ? 2 : 0) + (this.ready[i] ? 1 : 0)));
    for (const t of this.towers) {
      addText(t.kind);
      addText(t.path ?? "");
      [t.id, t.owner, t.x, t.y, t.level, t.spent, t.wait, t.charge, t.aim, t.rally].forEach(add);
    }
    addText(this.lesson ?? "");
    add(this.isStillWatching ? 1 : 0);
    CRAFTS.forEach((craft) => { add(this.seen[craft]); add(this.seenAgain[craft]); });
    [this.secondLook, this.hasLookedAgain ? 1 : 0, this.hasChangedHisMind ? 1 : 0].forEach(add);
    this.raids.forEach(add);
    for (const c of this.climbers) [c.tower, c.ticks, c.stays].forEach(add);
    for (const e of [...this.enemies, ...this.climbers.map((c) => c.enemy)]) {
      addText(e.kind);
      [e.id, e.lane, e.wave, e.health, e.from, e.to, e.leg, e.walked, e.x, e.y, e.slow, e.slowTicks, e.incoming,
        e.burn, e.burnTicks, e.spread, e.chill, e.frozen, e.firm, e.shatter, e.stunned, e.held, e.rush, e.goal, e.hasClimbed ? 1 : 0].forEach(add);
    }
    for (const s of this.shots) {
      addText(s.kind);
      addText(s.path ?? "");
      addText(s.hero ?? "");
      [s.id, s.owner, s.level, s.isGreat ? 1 : 0, s.target, s.fromX, s.fromY, s.toX, s.toY, s.ticksLeft].forEach(add);
    }
    for (const h of this.heroes) {
      addText(h.id);
      [h.x, h.y, h.post.x, h.post.y, h.level, h.health, h.down, h.wait, h.blows, h.aim, h.recharge, h.isSent ? 1 : 0, h.errand, h.leftPost?.x ?? 0, h.leftPost?.y ?? 0].forEach(add);
    }
    for (const r of this.rains) [r.id, r.player, r.x, r.y, r.damage, r.ticksLeft].forEach(add);
    for (const f of this.fires) [f.id, f.x, f.y, f.reach, f.burn, f.ticksLeft].forEach(add);
    for (const w of this.active) [w.wave, w.group, w.sent, w.wait, w.age, ...w.raid, w.hasRaided ? 1 : 0, w.left, ...w.open.map(Number)].forEach(add);
    return hash >>> 0;
  }
}

// ── Small helpers ────────────────────────────────────────────────────────────

export function footprintOf(field: Field, x: number, y: number): number[] {
  const cell = cellAt(field, x, y);
  return [cell, cell + 1, cell + field.width, cell + field.width + 1];
}

/** The middle of a tower, along one axis. */
export const towerCenter = (corner: number) => (corner + TOWER_SIZE / 2) * CELL;

/** Whether its next level is a choice. */
export const hasChoice = (tower: Tower) => TOWERS[tower.kind].paths.length > 0 && tower.level === TOWERS[tower.kind].levels.length;

/** The price of the next level. Before a choice is made, of the first one. */
export function upgradeCost(tower: Tower, path?: PathId): number {
  if (tower.level >= maxLevel(tower.kind)) return 0;
  const chosen = tower.path ?? pathOf(tower.kind, path ?? null)?.id ?? TOWERS[tower.kind].paths[0]?.id ?? null;
  return statsOf(tower.kind, tower.level + 1, chosen).cost;
}

/** What the Warlord calls it. A Mage without an element yet is nothing to him. */
const craftOf = ({ kind, path }: Shot): Craft | null => (kind === "mage" ? (path === "fire" || path === "ice" || path === "storm" ? path : null) : kind === "wall" ? null : kind);

const statsFor = (shot: Shot): TowerStats => (shot.hero ? HEROES[shot.hero].levels[shot.level - 1]! : statsOf(shot.kind, shot.level, shot.path));

function damageOf(shot: Shot): number {
  const stats = statsFor(shot);
  return shot.isGreat ? stats.greatDamage : stats.damage;
}

/** Sets an enemy on fire. A hotter fire replaces a cooler one, time included; the same one only burns longer. */
function ignite(enemy: Enemy, burn: number, ticks: number, spread: number): void {
  if (burn < enemy.burn) return;
  if (burn > enemy.burn) enemy.burnTicks = enemy.spread = 0;
  enemy.burn = burn;
  enemy.burnTicks = Math.max(enemy.burnTicks, ticks);
  enemy.spread = Math.max(enemy.spread, spread);
}

export function healthInWave(kind: EnemyKind, wave: number): number {
  let health = ENEMIES[kind].health * 100;
  for (let i = 1; i < wave; i++) health = Math.trunc((health * (100 + RULES.healthGrowth)) / 100);
  return Math.trunc(health / 100);
}

interface Flame { burn: number; burnTicks: number }
/** The fire with the most left to give. One that is almost out would do nothing. */
const hotter = (a: Flame | undefined, b: Flame): Flame | undefined =>
  b.burnTicks >= BURN_BEAT && (!a || b.burn * b.burnTicks > a.burn * a.burnTicks) ? { burn: b.burn, burnTicks: b.burnTicks } : a;

/** The one that flames leap to: the closest who isn't burning, if there is one. */
function closestUnlit(enemies: Enemy[], x: number, y: number, reach: number): Enemy[] {
  const gapTo = (e: Enemy) => (e.x - x) ** 2 + (e.y - y) ** 2;
  return enemies.filter((e) => e.burnTicks === 0 && isWithin(e.x - x, e.y - y, reach))
    .sort((p, q) => gapTo(p) - gapTo(q) || p.id - q.id).slice(0, 1);
}

/** One level up. They keep their wounds, but the extra strength is there at once. */
function grow(hero: Hero): void {
  const { levels } = HEROES[hero.id];
  const next = levels[hero.level];
  if (!next) return;
  if (hero.down === 0) hero.health += next.health - levels[hero.level - 1]!.health;
  hero.level += 1;
}

/** Whether a shot's straight way comes this close to a spot. Whole numbers only. */
function isPassing({ fromX, fromY, toX, toY }: Shot, x: number, y: number, reach: number): boolean {
  const [dx, dy, ax, ay] = [toX - fromX, toY - fromY, x - fromX, y - fromY];
  const length = dx * dx + dy * dy;
  const along = Math.max(0, Math.min(length, ax * dx + ay * dy));
  const [px, py] = length === 0 ? [0, 0] : [Math.trunc((dx * along) / length), Math.trunc((dy * along) / length)];
  return isWithin(ax - px, ay - py, reach);
}

/** Slowed or frozen. */
const isChilled = (enemy: Enemy) => enemy.slowTicks > 0 || enemy.frozen > 0;

const isWithin = (dx: number, dy: number, reach: number) => dx * dx + dy * dy <= reach * reach;

/** Is this enemy on the line of the shot, from the tower through where it hit and on to the end of its range? */
function isOnLine(enemy: Enemy, shot: Shot, range: number, width: number): boolean {
  const [dx, dy] = [shot.toX - shot.fromX, shot.toY - shot.fromY];
  const [ex, ey] = [enemy.x - shot.fromX, enemy.y - shot.fromY];
  const length = Math.floor(Math.sqrt(dx * dx + dy * dy));
  const along = ex * dx + ey * dy;
  return along >= 0 && along <= range * length && Math.abs(ex * dy - ey * dx) <= width * length;
}

function stepLength(field: Field, from: number, to: number): number {
  const isDiagonal = cellX(field, from) !== cellX(field, to) && cellY(field, from) !== cellY(field, to);
  return isDiagonal ? 1414 : CELL;
}

/** Is this enemy on, or stepping onto or past, any of these cells? */
function usesAny(field: Field, enemy: Enemy, footprint: number[]): boolean {
  if (footprint.includes(enemy.from) || footprint.includes(enemy.to)) return true;
  // A diagonal step brushes the two cells beside it.
  return footprint.includes(cellAt(field, cellX(field, enemy.from), cellY(field, enemy.to)))
    || footprint.includes(cellAt(field, cellX(field, enemy.to), cellY(field, enemy.from)));
}

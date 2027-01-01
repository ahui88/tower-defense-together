// ─────────────────────────────────────────────────────────────────────────────
// GAME DATA: every number you might want to change.
//
// Distances are in thousandths of a cell and times are in ticks (20 = 1 second),
// because the rules use whole numbers only. Whole numbers give the same answer on
// every computer, which multiplayer needs. The helpers below do the conversion.
// ─────────────────────────────────────────────────────────────────────────────

export const TICKS_PER_SECOND = 20;
export const CELL = 1000;

const cells = (n: number) => Math.round(n * CELL);
const seconds = (n: number) => Math.round(n * TICKS_PER_SECOND);
const cellsPerSecond = (n: number) => Math.round((n * CELL) / TICKS_PER_SECOND);

export const RULES = {
  startGold: 200,
  startLives: 20,
  /** Lives are shared, so each extra player adds some. */
  livesPerExtraPlayer: 10,
  waves: 10,
  breakTicks: seconds(20),
  /** Gold per second skipped when you call a wave early. */
  earlyGoldPerSecond: 1,
  /** Percent of everything spent on a tower that you get back. */
  refundBetweenWaves: 100,
  refundDuringWave: 50,
  /** Enemy health grows by this many percent per wave. */
  healthGrowth: 35,
  /** Percent of the normal health, for enemies from the gate of a player who chose Easy. */
  easyHealth: 70,
  /** Percent of your unspent gold you earn after each wave, and the most it can be. */
  interest: 5,
  interestMost: 20,
  clearBonus: (wave: number) => 10 + 3 * wave,
};

/** A wall doesn't shoot. It is the cheap brick of a maze, and can become any real tower later. */
export type TowerKind = "bolt" | "cannon" | "mage" | "wall";
export const TOWER_KINDS: TowerKind[] = ["bolt", "cannon", "mage", "wall"];

/** What a tower can become. You choose once: the Bolt at level 4, the Mage at level 2. */
export type PathId = "pierce" | "volley" | "fire" | "ice" | "storm";

/** Everything a tower does at some level. Whatever is 0 it doesn't do. */
export interface TowerStats {
  damage: number;
  cooldown: number;
  range: number;
  shotSpeed: number;
  /** Everything this close to the hit is hurt too. 0 = one target. */
  splash: number;
  /** Shots at once, each at a different enemy while there are enough. */
  arrows: number;
  /** Most shots of one salvo at the same enemy, when there are too few enemies. */
  arrowsPerEnemy: number;
  /** It goes on through everything this close to its line. */
  pierce: number;

  // Fire
  /** Damage every half second, and for how long. */
  burn: number;
  burnTicks: number;
  /** Whoever burns sets others this close alight. */
  spread: number;

  // Ice
  /** Percent slower per hit, and the most that adds up to. */
  slow: number;
  slowMax: number;
  slowTicks: number;
  /** This many hits freeze an enemy solid, for this long. */
  freezeAfter: number;
  freezeTicks: number;
  /** Damage to everyone around when a frozen enemy bursts. */
  shatter: number;

  // Lightning
  /** Enemies it jumps on to, and how far each jump reaches. Each hurts a little less. */
  jumps: number;
  jumpRange: number;
  /** Extra jumps between enemies who stand in the river. */
  riverJumps: number;

  // The great spell of the last level: every so many shots, one of these instead
  greatEvery: number;
  greatDamage: number;
  greatSplash: number;
  /** From the sky to the ground. */
  greatTicks: number;
  /** Whoever it hits can't move for this long. */
  stunTicks: number;
  /** The ground burns on for this long. */
  groundTicks: number;
}

const PLAIN: TowerStats = {
  damage: 0, cooldown: seconds(1), range: cells(5), shotSpeed: cellsPerSecond(16), splash: 0, arrows: 1, arrowsPerEnemy: 1, pierce: 0,
  burn: 0, burnTicks: 0, spread: 0, slow: 0, slowMax: 0, slowTicks: 0, freezeAfter: 0, freezeTicks: 0, shatter: 0,
  jumps: 0, jumpRange: 0, riverJumps: 0, greatEvery: 0, greatDamage: 0, greatSplash: 0, greatTicks: 0, stunTicks: 0, groundTicks: 0,
};

export interface TowerLevel extends TowerStats {
  cost: number;
  /** What is new, for the upgrade button. */
  about: string;
}

/** A list of levels where each one only says what changes from the one before. */
const levels = (first: Partial<TowerLevel>, ...rest: Partial<TowerLevel>[]): TowerLevel[] => {
  const all: TowerLevel[] = [{ ...PLAIN, cost: 0, about: "", ...first }];
  for (const next of rest) all.push({ ...all.at(-1)!, about: "", ...next });
  return all;
};

export interface TowerPath {
  id: PathId;
  name: string;
  /** From the level where you choose it. */
  levels: TowerLevel[];
}

export interface TowerData {
  name: string;
  job: string;
  /** The levels before the choice, or all of them. */
  levels: TowerLevel[];
  paths: TowerPath[];
  /** It can't reach what flies. */
  isGroundOnly?: boolean;
}

const MAGE = { cooldown: seconds(1.2), range: cells(5) };

export const TOWERS: Record<TowerKind, TowerData> = {
  bolt: {
    name: "Bolt", job: "Cheap. Strong in numbers",
    levels: levels(
      { cost: 20, damage: 5, cooldown: seconds(1), range: cells(5), shotSpeed: cellsPerSecond(20) },
      { cost: 30, damage: 10, about: "A second archer" },
      { cost: 45, damage: 20, about: "A third archer" },
    ),
    paths: [
      {
        id: "pierce", name: "Piercing arrows",
        levels: levels({
          cost: 90, damage: 45, range: cells(6), shotSpeed: cellsPerSecond(28), pierce: cells(0.5),
          about: "Goes through everyone in line, and reaches farther",
        }),
      },
      {
        id: "volley", name: "Volley",
        levels: levels({ cost: 90, damage: 12, arrows: 5, arrowsPerEnemy: 2, about: "Five arrows at once, two at most for one enemy" }),
      },
    ],
  },
  cannon: {
    name: "Cannon", job: "Hits groups on the ground", isGroundOnly: true,
    levels: levels(
      { cost: 60, damage: 14, cooldown: seconds(1.35), range: cells(5), shotSpeed: cellsPerSecond(10), splash: cells(1.5) },
      { cost: 90, damage: 28, about: "A bigger gun" },
      { cost: 135, damage: 56, about: "The biggest gun" },
    ),
    paths: [],
  },
  mage: {
    name: "Mage", job: "Becomes fire, ice or lightning at level 2",
    levels: levels({ cost: 40, damage: 12, ...MAGE, shotSpeed: cellsPerSecond(14) }),
    paths: [
      {
        id: "fire", name: "Fire",
        levels: levels(
          {
            cost: 50, damage: 14, ...MAGE, shotSpeed: cellsPerSecond(13), burn: 6, burnTicks: seconds(3),
            about: "Sets an enemy on fire for 3 seconds",
          },
          { cost: 90, damage: 24, burn: 12, spread: cells(1.1), about: "The fire spreads to everyone close" },
          {
            cost: 160, damage: 34, burn: 18, greatEvery: 5, greatDamage: 100, greatSplash: cells(2), greatTicks: seconds(0.8), groundTicks: seconds(3),
            about: "Every fifth spell is a meteor that leaves the ground burning",
          },
        ),
      },
      {
        id: "ice", name: "Ice",
        levels: levels(
          {
            cost: 50, damage: 9, ...MAGE, shotSpeed: cellsPerSecond(15), splash: cells(0.8), slow: 20, slowMax: 40, slowTicks: seconds(2),
            about: "Slows, and every hit slows more",
          },
          { cost: 90, damage: 14, splash: cells(1), slowMax: 40, freezeAfter: 3, freezeTicks: seconds(0.8), about: "The third hit freezes solid" },
          { cost: 160, damage: 24, splash: cells(1.2), slowMax: 45, shatter: 50, about: "Frozen enemies burst and hurt those around them" },
        ),
      },
      {
        id: "storm", name: "Lightning",
        levels: levels(
          { cost: 50, damage: 15, ...MAGE, shotSpeed: cells(20), jumps: 2, jumpRange: cells(2), about: "Jumps on to 2 more enemies" },
          { cost: 90, damage: 28, jumps: 4, riverJumps: 1, about: "Jumps 4 times, and once more in the river" },
          {
            cost: 160, damage: 50, greatEvery: 5, greatDamage: 140, greatSplash: cells(1.5), greatTicks: seconds(0.3), stunTicks: seconds(1),
            about: "Every fifth spell is a huge strike that stuns",
          },
        ),
      },
    ],
  },
  wall: {
    name: "Wall", job: "Cheap maze. Becomes a tower later",
    levels: levels({ cost: 5, range: 0 }),
    paths: [],
  },
};

export const costOf = (kind: TowerKind) => TOWERS[kind].levels[0]!.cost;

export const maxLevel = (kind: TowerKind) => TOWERS[kind].levels.length + (TOWERS[kind].paths[0]?.levels.length ?? 0);

export const pathOf = (kind: TowerKind, id: PathId | null) => TOWERS[kind].paths.find((path) => path.id === id);

/** A level that exists, or the highest one of its kind. */
export function statsOf(kind: TowerKind, level: number, id: PathId | null): TowerLevel {
  const own = TOWERS[kind].levels;
  const all = [...own, ...(pathOf(kind, id)?.levels ?? [])];
  return all[Math.min(level, all.length) - 1]!;
}

/** Each jump of lightning keeps this many percent of the damage. */
export const JUMP_KEEPS = 85;
/** Fire hurts every half second. */
export const BURN_BEAT = seconds(0.5);
/** After thawing, an enemy can't be frozen again for a while, or it would never move. */
export const FIRM_TICKS = seconds(5);
export const SHATTER_REACH = cells(1.5);

// ── Reactions ────────────────────────────────────────────────────────────────

/** What towers of two kinds do together, whoever they belong to. Heroes' shots count as the tower's they look like. */
export type ReactionId = "current" | "icebreaker" | "wildfire" | "flaming";
export const REACTION_IDS: ReactionId[] = ["current", "icebreaker", "wildfire", "flaming"];

export interface ReactionData {
  name: string;
  about: string;
  /** The two that make it, as kinds or paths of towers. */
  of: [TowerKind | PathId, TowerKind | PathId];
}

export const REACTIONS: Record<ReactionId, ReactionData> = {
  current: { name: "Cold current", about: "Lightning jumps farther and more often between chilled enemies", of: ["ice", "storm"] },
  icebreaker: { name: "Icebreaker", about: "Cannon blasts hurt frozen enemies twice as much. Ice freezes from level 3", of: ["ice", "cannon"] },
  wildfire: { name: "Wildfire", about: "A Cannon blast on a burning enemy sets everyone it hits on fire", of: ["fire", "cannon"] },
  flaming: { name: "Flaming arrows", about: "Arrows that meet fire on their way, or hit a burning enemy, pass the flames on to another", of: ["fire", "bolt"] },
};

export const REACT = {
  /** Between two chilled enemies: how far lightning jumps, and how many of those jumps are free. */
  currentRange: cells(3.5),
  currentJumps: 2,
  /** Percent of a blast's damage to whoever is frozen. */
  icebreaker: 200,
  /** How close to a burning enemy an arrow has to fly. */
  flameReach: cells(1),
  /** How far the flames leap from someone who burns already to one who does not. */
  flameLeap: cells(1.5),
};

export type EnemyKind = "walker" | "runner" | "brute" | "flyer" | "boss";

export interface EnemyData {
  name: string;
  /** In wave 1 terms; see healthGrowth. */
  health: number;
  speed: number;
  gold: number;
  /** Lives lost when it reaches the core. */
  lives: number;
  /** How hard it hits a hero who stops it, once a second, in wave 1 terms. */
  blow: number;
  /** It goes straight over any maze, and Cannons can't hit it. */
  flies?: boolean;
}

/** The Warlord can't be frozen or stunned, and slows only this many percent at most. */
export const BOSS_SLOW_MOST = 20;
/** Every so often it roars, and everyone this close to it runs for a while, this many percent faster. */
export const ROAR = { every: seconds(6), reach: cells(3), ticks: seconds(3), faster: 40 };
/** Percent harder per wave that enemies hit. */
export const BLOW_GROWTH = 20;

export const ENEMIES: Record<EnemyKind, EnemyData> = {
  walker: { name: "Walker", health: 30, speed: cellsPerSecond(1.5), gold: 4, lives: 1, blow: 8 },
  runner: { name: "Runner", health: 18, speed: cellsPerSecond(2.6), gold: 4, lives: 1, blow: 5 },
  brute: { name: "Brute", health: 120, speed: cellsPerSecond(1), gold: 12, lives: 3, blow: 18 },
  flyer: { name: "Flyer", health: 15, speed: cellsPerSecond(1.6), gold: 5, lives: 1, blow: 6, flies: true },
  boss: { name: "Warlord", health: 250, speed: cellsPerSecond(0.8), gold: 60, lives: 10, blow: 40 },
};

export interface WaveGroup {
  kind: EnemyKind;
  count: number;
  /** Ticks between two of them. */
  gap: number;
}

const walkers = (count: number): WaveGroup => ({ kind: "walker", count, gap: seconds(0.8) });
const runners = (count: number): WaveGroup => ({ kind: "runner", count, gap: seconds(0.5) });
const brutes = (count: number): WaveGroup => ({ kind: "brute", count, gap: seconds(2) });
const flyers = (count: number): WaveGroup => ({ kind: "flyer", count, gap: seconds(1.1) });
const boss: WaveGroup = { kind: "boss", count: 1, gap: seconds(3) };

/** Groups arrive one after another. */
export const WAVES: WaveGroup[][] = [
  [walkers(10)],
  [walkers(14)],
  [runners(14)],
  [flyers(5), walkers(10)],
  [brutes(2), boss, walkers(8)],
  [walkers(22)],
  [runners(14), flyers(8)],
  [brutes(8), runners(8)],
  [walkers(18), flyers(9), brutes(5)],
  [runners(12), walkers(20), boss, brutes(8)],
];

const hasKind = (kind: EnemyKind) => (wave: number) => WAVES[wave - 1]?.some((g) => g.kind === kind) ?? false;
export const hasBoss = hasKind("boss");
export const hasFlyers = hasKind("flyer");
/** The first wave after this one that has it, or 0. */
export const nextWith = (has: (wave: number) => boolean, after: number) => WAVES.findIndex((_, i) => i >= after && has(i + 1)) + 1;

// ── Heroes ───────────────────────────────────────────────────────────────────

/** Every player brings one. */
export type HeroId = "warden" | "huntress" | "runekeeper" | "captain";
export const HERO_IDS: HeroId[] = ["warden", "huntress", "runekeeper", "captain"];
export const isHeroId = (id: unknown): id is HeroId => HERO_IDS.includes(id as HeroId);

/** What a hero does at some level. Whatever is 0 they don't do. */
export interface HeroLevel extends TowerStats {
  cost: number;
  /** The wave that has to have started, or a hero would outgrow the enemies and win alone. */
  from: number;
  health: number;
  /** Enemies they can stop at once. The others walk past. Only those they stop hit back. */
  holds: number;
  /** Every so many blows they sweep through everyone close. */
  sweepEvery: number;
  /** When they fall, damage to everyone close, who are also stunned. */
  lastStand: number;
  /** Percent faster that towers close to them shoot. */
  faster: number;
  /** Their power: damage (for a rain of arrows, twice a second), and how long it lasts. */
  powerDamage: number;
  powerTicks: number;
  about: string;
}

export interface HeroData {
  name: string;
  job: string;
  /** Fights from afar, and the shot looks like this tower's. Without it, they go and meet the enemy with a blade. */
  shot?: { kind: TowerKind; path: PathId | null };
  power: { name: string; about: string; reach: number };
  levels: HeroLevel[];
}

/** The same for all of them. */
export const HERO = {
  /** The part of a blow in which they stand still, following through. */
  swing: seconds(0.3),
  speed: cellsPerSecond(3.2),
  /** How far from their post they go to meet someone, and how far a sweep reaches. */
  guards: cells(3),
  /** The longest walk they make for it, so they never run around a whole maze after someone behind a wall. */
  detour: cells(4.5),
  sweep: cells(1.5),
  /** How close a tower has to be to shoot faster. */
  aura: cells(4),
  /** Ticks until they stand again after falling. */
  downTicks: seconds(15),
  stunTicks: seconds(2),
  /** Ticks until the power is ready again. */
  recharge: seconds(25),
  /** A rain of arrows falls this often. */
  rainBeat: seconds(0.5),
};

const heroLevels = (first: Partial<HeroLevel>, ...rest: Partial<HeroLevel>[]): HeroLevel[] => {
  const all: HeroLevel[] = [{
    ...PLAIN, cost: 0, from: 0, health: 0, holds: 0, sweepEvery: 0, lastStand: 0, faster: 0, powerDamage: 0, powerTicks: 0, about: "", ...first,
  }];
  for (const next of rest) all.push({ ...all.at(-1)!, about: "", ...next });
  return all;
};

export const HEROES: Record<HeroId, HeroData> = {
  warden: {
    name: "Warden", job: "Stops enemies and fights them up close",
    power: { name: "Lion's leap", about: "Leaps to a spot, stuns everyone there and holds it", reach: cells(2) },
    levels: heroLevels(
      { cooldown: seconds(0.8), range: cells(0.9), damage: 16, health: 160, holds: 1, powerDamage: 20, powerTicks: seconds(2) },
      { cost: 60, damage: 36, health: 300, holds: 2, powerDamage: 40, about: "Stops two enemies at once" },
      { cost: 100, from: 3, damage: 70, health: 520, sweepEvery: 4, powerDamage: 75, about: "Every fourth blow sweeps through everyone close" },
      { cost: 170, from: 6, damage: 110, health: 750, holds: 3, powerDamage: 120, about: "Stops three enemies at once" },
      { cost: 280, from: 8, damage: 170, health: 1100, holds: 4, sweepEvery: 3, lastStand: 600, powerDamage: 180, about: "If he falls, the light of the crystal strikes everyone close" },
    ),
  },
  huntress: {
    name: "Huntress", job: "Long bow. Hits flyers anywhere, stops nobody",
    shot: { kind: "bolt", path: null },
    power: { name: "Rain of arrows", about: "Arrows rain on a spot for 3 seconds, and on those who fly over it", reach: cells(2) },
    levels: heroLevels(
      { cooldown: seconds(0.9), range: cells(6), shotSpeed: cellsPerSecond(24), damage: 12, powerDamage: 9, powerTicks: seconds(3) },
      { cost: 60, damage: 23, powerDamage: 17, about: "Nearly twice the damage" },
      { cost: 100, from: 3, damage: 22, arrows: 2, arrowsPerEnemy: 2, powerDamage: 28, about: "Two arrows at once" },
      { cost: 170, from: 6, damage: 31, range: cells(6.5), powerDamage: 38, about: "Shoots farther, and harder" },
      { cost: 280, from: 8, damage: 34, arrows: 3, powerDamage: 55, about: "Three arrows at once" },
    ),
  },
  runekeeper: {
    name: "Runekeeper", job: "Slows everyone in a small area",
    shot: { kind: "mage", path: "ice" },
    power: { name: "Deep frost", about: "Freezes everyone in a circle", reach: cells(2.2) },
    levels: heroLevels(
      {
        cooldown: seconds(1.2), range: cells(4.5), shotSpeed: cellsPerSecond(15), damage: 8, splash: cells(1),
        slow: 20, slowMax: 35, slowTicks: seconds(2), powerDamage: 10, powerTicks: seconds(2),
      },
      { cost: 60, damage: 20, slowMax: 40, powerDamage: 20, powerTicks: seconds(2.3), about: "Slows more" },
      { cost: 100, from: 3, damage: 25, splash: cells(1.2), slowMax: 45, powerDamage: 35, powerTicks: seconds(2.6), about: "Slows more, in a wider area" },
      { cost: 170, from: 6, damage: 32, slowMax: 45, freezeAfter: 3, freezeTicks: seconds(0.8), powerDamage: 60, powerTicks: seconds(3), about: "The third hit freezes solid" },
      { cost: 280, from: 8, damage: 42, splash: cells(1.4), slowMax: 50, freezeTicks: seconds(1), powerDamage: 100, powerTicks: seconds(3.5), about: "Wider, colder and longer" },
    ),
  },
  captain: {
    name: "Captain", job: "Towers close by shoot faster. Weak in a fight",
    power: { name: "Battle cry", about: "Towers around a spot shoot twice as fast", reach: cells(3.5) },
    levels: heroLevels(
      { cooldown: seconds(0.8), range: cells(0.9), damage: 10, health: 140, holds: 1, faster: 18, powerTicks: seconds(5) },
      { cost: 60, damage: 20, health: 250, faster: 28, powerTicks: seconds(5.5), about: "Towers shoot 28% faster" },
      { cost: 100, from: 3, damage: 36, health: 420, faster: 38, powerTicks: seconds(6), about: "Towers shoot 38% faster" },
      { cost: 170, from: 6, damage: 58, health: 620, holds: 2, faster: 48, powerTicks: seconds(6.5), about: "Towers shoot 48% faster. Stops two enemies" },
      { cost: 280, from: 8, damage: 90, health: 900, faster: 60, powerTicks: seconds(7.5), about: "Towers shoot 60% faster" },
    ),
  },
};

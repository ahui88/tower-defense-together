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
  clearBonus: (wave: number) => 10 + 3 * wave,
};

export type TowerKind = "bolt" | "cannon" | "frost";
export const TOWER_KINDS: TowerKind[] = ["bolt", "cannon", "frost"];

/** What a tower can become at its last level. You choose once. */
export type PathId = "pierce" | "volley";

export interface TowerPath {
  id: PathId;
  name: string;
  about: string;
  cost: number;
  /** Per arrow. */
  damage: number;
  range: number;
  shotSpeed: number;
  /** Arrows per shot, each at a different enemy while there are enough. */
  arrows: number;
  /** Most arrows of one shot at the same enemy, when there are too few enemies. */
  arrowsPerEnemy: number;
  /** An arrow goes on through everything this close to its line. 0 = it stops at the first. */
  pierce: number;
}

export interface TowerData {
  name: string;
  job: string;
  cost: number;
  /** Price of level 2 and level 3. */
  upgradeCost: number[];
  /** The choice at level 4, or empty if there is none. */
  paths: TowerPath[];
  /** Per level. */
  damage: number[];
  cooldown: number;
  range: number;
  shotSpeed: number;
  /** Everything this close to the hit is hurt too. 0 = one target. */
  splash: number;
  /** Percent slower, per level. */
  slow: number[];
  slowTicks: number;
}

export const TOWERS: Record<TowerKind, TowerData> = {
  bolt: {
    name: "Bolt", job: "Cheap. Strong in numbers",
    cost: 20, upgradeCost: [30, 45], damage: [5, 10, 20],
    paths: [
      {
        id: "pierce", name: "Piercing arrows", about: "Goes through everyone in line, and reaches farther",
        cost: 90, damage: 45, range: cells(6), shotSpeed: cellsPerSecond(22), arrows: 1, arrowsPerEnemy: 1, pierce: cells(0.5),
      },
      {
        id: "volley", name: "Volley", about: "Five arrows at once, two at most for one enemy",
        cost: 90, damage: 12, range: cells(5), shotSpeed: cellsPerSecond(16), arrows: 5, arrowsPerEnemy: 2, pierce: 0,
      },
    ],
    cooldown: seconds(1), range: cells(5), shotSpeed: cellsPerSecond(16),
    splash: 0, slow: [0, 0, 0], slowTicks: 0,
  },
  cannon: {
    name: "Cannon", job: "Hits groups",
    cost: 60, upgradeCost: [90, 135], paths: [], damage: [14, 28, 56],
    cooldown: seconds(1.35), range: cells(5), shotSpeed: cellsPerSecond(10),
    splash: cells(1.5), slow: [0, 0, 0], slowTicks: 0,
  },
  frost: {
    name: "Frost", job: "Slows groups, so everything else hits more",
    cost: 40, upgradeCost: [60, 90], paths: [], damage: [3, 6, 12],
    cooldown: seconds(1), range: cells(4.5), shotSpeed: cellsPerSecond(14),
    splash: cells(1.5), slow: [35, 45, 55], slowTicks: seconds(2),
  },
};

/** Everything a tower does at some level. */
export interface TowerStats {
  damage: number;
  cooldown: number;
  range: number;
  shotSpeed: number;
  splash: number;
  slow: number;
  slowTicks: number;
  arrows: number;
  arrowsPerEnemy: number;
  pierce: number;
}

export const maxLevel = (kind: TowerKind) => TOWERS[kind].upgradeCost.length + 1 + (TOWERS[kind].paths.length > 0 ? 1 : 0);

export const pathOf = (kind: TowerKind, id: PathId | null) => TOWERS[kind].paths.find((path) => path.id === id);

export function statsOf(kind: TowerKind, level: number, id: PathId | null): TowerStats {
  const data = TOWERS[kind];
  const { cooldown, splash, slowTicks } = data;
  const path = pathOf(kind, id);
  const { damage, range, shotSpeed, arrows, arrowsPerEnemy, pierce } =
    path ?? { ...data, damage: data.damage[level - 1]!, arrows: 1, arrowsPerEnemy: 1, pierce: 0 };
  return { damage, cooldown, range, shotSpeed, splash, slow: data.slow[level - 1] ?? 0, slowTicks, arrows, arrowsPerEnemy, pierce };
}

export type EnemyKind = "walker" | "runner" | "brute";

export interface EnemyData {
  name: string;
  /** In wave 1 terms; see healthGrowth. */
  health: number;
  speed: number;
  gold: number;
  /** Lives lost when it reaches the core. */
  lives: number;
}

export const ENEMIES: Record<EnemyKind, EnemyData> = {
  walker: { name: "Walker", health: 30, speed: cellsPerSecond(1.5), gold: 4, lives: 1 },
  runner: { name: "Runner", health: 18, speed: cellsPerSecond(2.6), gold: 4, lives: 1 },
  brute: { name: "Brute", health: 120, speed: cellsPerSecond(1), gold: 12, lives: 3 },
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

/** Groups arrive one after another. */
export const WAVES: WaveGroup[][] = [
  [walkers(10)],
  [walkers(14)],
  [runners(14)],
  [walkers(12), runners(8)],
  [brutes(4), walkers(8)],
  [walkers(22)],
  [runners(26)],
  [brutes(8), runners(8)],
  [walkers(18), brutes(5), runners(10)],
  [runners(12), walkers(20), brutes(10)],
];
